"""Data access layer: every DB query the app runs lives here."""

import secrets
import string
from collections.abc import Sequence
from datetime import datetime, timedelta

from sqlalchemy import or_, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlmodel import col, select

from app.models import URL, utcnow

BASE62_ALPHABET = string.digits + string.ascii_letters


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
    custom_alias: str | None = None,
    expires_in_days: int | None = None,
    code_length: int = 6,
    max_attempts: int = 5,
) -> URL:
    """Insert a URL. Uniqueness is enforced by the DB's unique index, so concurrent inserts can't race."""
    expires_at = utcnow() + timedelta(days=expires_in_days) if expires_in_days else None
    attempts = 1 if custom_alias else max_attempts

    for _ in range(attempts):
        url = URL(long_url=long_url, short_code=custom_alias or generate_short_code(code_length), expires_at=expires_at)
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


async def resolve_and_count(session: AsyncSession, short_code: str, now: datetime | None = None) -> str | None:
    """Hot path for redirects: one indexed UPDATE ... RETURNING both counts the click and fetches the target.

    The increment happens in SQL (click_count + 1), so concurrent clicks never lose updates.
    Returns None when the code is unknown or expired.
    """
    now = now or utcnow()
    stmt = (
        update(URL)
        .where(col(URL.short_code) == short_code)
        .where(or_(col(URL.expires_at).is_(None), col(URL.expires_at) > now))
        .values(click_count=col(URL.click_count) + 1)
        .returning(col(URL.long_url))
        .execution_options(synchronize_session=False)  # skip ORM identity-map sync on the hot path
    )
    long_url = (await session.execute(stmt)).scalar_one_or_none()
    await session.commit()
    return long_url


async def list_urls(
    session: AsyncSession, short_codes: Sequence[str] | None = None, limit: int = 50, offset: int = 0
) -> Sequence[URL]:
    stmt = select(URL).order_by(col(URL.created_at).desc()).limit(limit).offset(offset)
    if short_codes:
        stmt = stmt.where(col(URL.short_code).in_(short_codes))
    return (await session.execute(stmt)).scalars().all()
