"""Data access layer: every DB query the app runs lives here."""

import secrets
import string
from collections.abc import Sequence
from datetime import date, datetime, timedelta
from typing import Any

from sqlalchemy import ColumnElement, String, bindparam, case, delete, distinct, func, literal, or_, update
from sqlalchemy.dialects import postgresql, sqlite
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlmodel import col, select

from app.models import URL, LinkClicks, utcnow

BASE62_ALPHABET = string.digits + string.ascii_letters
MAX_SOURCES = 100  # sites per link per day, so made-up referers can't fill the database


class AliasTakenError(Exception):
    """The requested custom alias already exists."""


class CodeSpaceExhaustedError(Exception):
    """Random code generation collided too many times in a row."""


def generate_short_code(length: int = 6) -> str:
    # 62^6 ≈ 56.8 billion codes; secrets makes codes unguessable (no sequential enumeration).
    return "".join(secrets.choice(BASE62_ALPHABET) for _ in range(length))


async def create_url(
    session: AsyncSession,
    long_url: str,
    owner_id: str | None = None,
    custom_alias: str | None = None,
    expires_in_days: int | None = None,
    code_length: int = 6,
    max_attempts: int = 5,
) -> URL:
    """Insert a URL. Uniqueness is enforced by the DB's unique index, so concurrent inserts can't race."""
    expires_at = utcnow() + timedelta(days=expires_in_days) if expires_in_days else None
    attempts = 1 if custom_alias else max_attempts

    for _ in range(attempts):
        url = URL(
            long_url=long_url,
            short_code=custom_alias or generate_short_code(code_length),
            owner_id=owner_id,
            expires_at=expires_at,
        )
        session.add(url)
        try:
            await session.commit()
        except IntegrityError:
            await session.rollback()
            if custom_alias:
                raise AliasTakenError(custom_alias) from None
            continue  # rare random collision: draw a new code
        await session.refresh(url)
        return url

    raise CodeSpaceExhaustedError(f"No free code after {max_attempts} attempts")


def _working(short_code: str, now: datetime) -> tuple[ColumnElement[bool], ...]:
    """The link with this code, unless it has expired or been deleted."""
    return (
        col(URL.short_code) == short_code,
        col(URL.long_url) != "",  # a click that read the clock just before a delete would still pass the expiry
        or_(col(URL.expires_at).is_(None), col(URL.expires_at) > now),
    )


async def resolve(session: AsyncSession, short_code: str, now: datetime | None = None) -> str | None:
    """Where a code leads, without counting. None when the code is unknown or expired."""
    stmt = select(col(URL.long_url)).where(*_working(short_code, now or utcnow()))
    return (await session.execute(stmt)).scalar_one_or_none()


async def resolve_and_count(
    session: AsyncSession,
    short_code: str,
    source: str = "direct",
    device: str = "computer",
    now: datetime | None = None,
) -> str | None:
    """Hot path for redirects: one indexed UPDATE ... RETURNING both counts the click and fetches the target.

    The increment happens in SQL (click_count + 1), so concurrent clicks never lose updates.
    A second statement adds to the day's total in the same transaction.
    Returns None when the code is unknown or expired.
    """
    now = now or utcnow()
    stmt = (
        update(URL)
        .where(*_working(short_code, now))
        .values(click_count=col(URL.click_count) + 1)
        .returning(col(URL.id), col(URL.long_url))
        .execution_options(synchronize_session=False)  # skip ORM identity-map sync on the hot path
    )
    link = (await session.execute(stmt)).one_or_none()
    if link:
        await _count_day(session, link.id, now.date(), source, device)
    await session.commit()
    return link.long_url if link else None


async def _count_day(session: AsyncSession, url_id: int, day: date, source: str, device: str) -> None:
    """Add one to the day's total, in the caller's transaction."""
    # Other sites this link already has today. "other" and "direct" don't use up a place.
    taken = (
        select(func.count(distinct(col(LinkClicks.source))))
        .where(col(LinkClicks.url_id) == url_id, col(LinkClicks.day) == day)
        .where(col(LinkClicks.source).not_in([source, "other", "direct"]))
        .scalar_subquery()
    )
    name = literal(source, String(100))
    if source != "direct":  # not a site, so it is never folded into "other"
        name = case((taken < MAX_SOURCES, name), else_="other")
    insert = postgresql.insert if session.get_bind().dialect.name == "postgresql" else sqlite.insert
    stmt = insert(LinkClicks).values(
        url_id=url_id,
        day=day,
        source=name,
        device=device,
        clicks=1,
    )
    await session.execute(
        stmt.on_conflict_do_update(
            index_elements=["url_id", "day", "source", "device"], set_={"clicks": col(LinkClicks.clicks) + 1}
        )
    )


async def clicks_since(
    session: AsyncSession, short_code: str, owner_id: str, since: date
) -> Sequence[LinkClicks] | None:
    """A link's daily totals from a day on. None when the owner has no such link."""
    stmt = select(col(URL.id)).where(col(URL.short_code) == short_code, col(URL.owner_id) == owner_id)
    url_id = (await session.execute(stmt)).scalar_one_or_none()
    if url_id is None:
        return None
    totals = select(LinkClicks).where(col(LinkClicks.url_id) == url_id, col(LinkClicks.day) >= since)
    return (await session.execute(totals)).scalars().all()


async def list_urls(session: AsyncSession, owner_id: str, limit: int = 100, offset: int = 0) -> Sequence[URL]:
    stmt = (
        select(URL)
        .where(col(URL.owner_id) == owner_id)
        .order_by(col(URL.created_at).desc(), col(URL.id).desc())
        .limit(limit)
        .offset(offset)
    )
    return (await session.execute(stmt)).scalars().all()


async def update_url(session: AsyncSession, short_code: str, owner_id: str, changes: dict[str, Any]) -> URL | None:
    """Apply an UpdateLinkRequest's sent fields. None when the owner has no such link.

    One UPDATE that checks the owner, so an edit can't bring back a link that is being deleted at the same moment.
    """
    values: dict[str, Any] = {"owner_id": owner_id}  # unchanged; keeps the statement valid when nothing else is sent
    if changes.get("long_url"):
        values["long_url"] = changes["long_url"]
    if "expires_in_days" in changes:
        days = changes["expires_in_days"]
        # Stopping (0) is dated a day back, so it reads as stopped on devices whose clock runs behind.
        values["expires_at"] = None if days is None else utcnow() + timedelta(days=days or -1)
    stmt = (
        update(URL)
        .where(col(URL.short_code) == short_code, col(URL.owner_id) == owner_id)
        .values(**values)
        .returning(URL)
    )
    url = (await session.execute(stmt)).scalar_one_or_none()
    await session.commit()
    return url


async def _retire(session: AsyncSession, *which: ColumnElement[bool]) -> int:
    """Delete links for good and say how many.

    The emptied rows stay, so a code that is already printed or shared can never be claimed by someone else.
    """
    stmt = update(URL).where(*which).values(long_url="", owner_id=None, expires_at=utcnow()).returning(col(URL.id))
    retired = (await session.execute(stmt)).scalars().all()
    # Ids go into the SQL itself: one account can have more links than a query takes parameters.
    ids = bindparam("ids", retired, expanding=True, literal_execute=True)
    await session.execute(delete(LinkClicks).where(col(LinkClicks.url_id).in_(ids)))
    await session.commit()
    return len(retired)


async def retire_url(session: AsyncSession, short_code: str, owner_id: str) -> bool:
    """Delete one link. False when the owner has no such link."""
    return await _retire(session, col(URL.short_code) == short_code, col(URL.owner_id) == owner_id) == 1


async def retire_account(session: AsyncSession, owner_id: str) -> int:
    """Delete every link of an account that no longer exists."""
    return await _retire(session, col(URL.owner_id) == owner_id)
