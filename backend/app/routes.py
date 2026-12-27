"""HTTP layer: request parsing, status codes and response shaping. No SQL here."""

import re
from collections import Counter
from datetime import UTC, datetime, timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Path, Query, Request, status
from fastapi.responses import RedirectResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app import crud, visitor
from app.auth import CurrentUser, account_is_gone, key_limiter
from app.config import Settings, get_settings
from app.database import get_session
from app.models import URL, utcnow
from app.ratelimit import SlidingWindowLimiter, enforce
from app.schemas import (
    ALIAS_PATTERN,
    ClerkEvent,
    DayClicks,
    ErrorResponse,
    LinksResponse,
    NamedClicks,
    ShortenRequest,
    StatsResponse,
    UpdateLinkRequest,
    URLResponse,
)

SessionDep = Annotated[AsyncSession, Depends(get_session)]
SettingsDep = Annotated[Settings, Depends(get_settings)]

# Every route under /api/v1 takes CurrentUser and answers only for that person.
api_router = APIRouter(
    prefix="/api/v1", tags=["api"], responses={401: {"model": ErrorResponse}, 503: {"model": ErrorResponse}}
)
redirect_router = APIRouter(tags=["redirect"])

shorten_limiter = SlidingWindowLimiter(get_settings().shorten_rate_limit, window=60)


def as_utc(value: datetime | None) -> datetime | None:
    # SQLite drops tzinfo; values are always stored as UTC, so re-attach it for clients.
    return value.replace(tzinfo=UTC) if value and value.tzinfo is None else value


def to_response(url: URL, settings: Settings) -> URLResponse:
    return URLResponse(
        long_url=url.long_url,
        short_code=url.short_code,
        short_url=f"{settings.base_url.rstrip('/')}/{url.short_code}",
        click_count=url.click_count,
        created_at=as_utc(url.created_at),
        expires_at=as_utc(url.expires_at),
    )


def ranked(counts: Counter[str]) -> list[NamedClicks]:
    """The five biggest, then "other" with everything else."""
    other = counts.pop("other", 0)
    rows = sorted(counts.items(), key=lambda row: (-row[1], row[0]))
    other += sum(clicks for _, clicks in rows[5:])
    top = rows[:5] + ([("other", other)] if other else [])
    return [NamedClicks(name=name, clicks=clicks) for name, clicks in top]


@api_router.post(
    "/shorten",
    response_model=URLResponse,
    status_code=status.HTTP_201_CREATED,
    responses={409: {"model": ErrorResponse}, 429: {"model": ErrorResponse}},
)
async def shorten(
    payload: ShortenRequest, user: CurrentUser, session: SessionDep, settings: SettingsDep
) -> URLResponse:
    enforce(shorten_limiter, user)
    try:
        url = await crud.create_url(
            session,
            long_url=str(payload.long_url),
            owner_id=user,
            custom_alias=payload.custom_alias,
            expires_in_days=payload.expires_in_days,
            code_length=settings.short_code_length,
            max_attempts=settings.max_code_attempts,
        )
    except crud.AliasTakenError:
        raise HTTPException(status.HTTP_409_CONFLICT, f"Alias '{payload.custom_alias}' is already taken") from None
    except crud.CodeSpaceExhaustedError:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Could not allocate a short code, retry") from None
    return to_response(url, settings)


@api_router.get("/links", response_model=LinksResponse)
async def links(
    user: CurrentUser,
    session: SessionDep,
    settings: SettingsDep,
    limit: Annotated[int, Query(ge=1, le=500)] = 100,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> LinksResponse:
    urls = await crud.list_urls(session, user, limit=limit, offset=offset)
    return LinksResponse(items=[to_response(u, settings) for u in urls])


@api_router.get(
    "/links/{short_code}/stats", response_model=StatsResponse, responses={404: {"model": ErrorResponse}}
)
async def link_stats(
    short_code: Annotated[str, Path(pattern=ALIAS_PATTERN)], user: CurrentUser, session: SessionDep
) -> StatsResponse:
    since = utcnow().date() - timedelta(days=29)  # 30 days including today
    rows = await crud.clicks_since(session, short_code, user, since)
    if rows is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Link not found")  # same answer as delete_link, same reason
    days, sources, devices = Counter(), Counter(), Counter()
    for row in rows:
        days[row.day] += row.clicks
        sources[row.source] += row.clicks
        devices[row.device] += row.clicks
    window = [since + timedelta(days=n) for n in range(30)]
    return StatsResponse(
        clicks=sum(days.values()),
        days=[DayClicks(day=day, clicks=days[day]) for day in window],
        sources=ranked(sources),
        devices=ranked(devices),
    )


@api_router.patch("/links/{short_code}", response_model=URLResponse, responses={404: {"model": ErrorResponse}})
async def update_link(
    short_code: Annotated[str, Path(pattern=ALIAS_PATTERN)],
    payload: UpdateLinkRequest,
    user: CurrentUser,
    session: SessionDep,
    settings: SettingsDep,
) -> URLResponse:
    url = await crud.update_url(session, short_code, user, payload.model_dump(mode="json", exclude_unset=True))
    if url is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Link not found")  # same answer as delete_link, same reason
    return to_response(url, settings)


@api_router.delete(
    "/links/{short_code}", status_code=status.HTTP_204_NO_CONTENT, responses={404: {"model": ErrorResponse}}
)
async def delete_link(
    short_code: Annotated[str, Path(pattern=ALIAS_PATTERN)], user: CurrentUser, session: SessionDep
) -> None:
    if not await crud.retire_url(session, short_code, user):
        # Same answer for "not yours" and "doesn't exist", so nobody can probe for other people's links.
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Link not found")


@redirect_router.post("/webhooks/clerk", status_code=status.HTTP_204_NO_CONTENT, include_in_schema=False)
async def clerk_event(event: ClerkEvent, request: Request, session: SessionDep, settings: SettingsDep) -> None:
    """Clerk announces a deleted account; its links go too.

    Anyone can post here, so the message is only a hint: nothing happens until Clerk confirms the account is gone.
    """
    user = str(event.data.get("id"))
    if event.type != "user.deleted" or not re.fullmatch(r"user_\w+", user, re.ASCII):
        return
    enforce(key_limiter, request.client.host if request.client else "unknown")
    if not await account_is_gone(user, settings):
        raise HTTPException(status.HTTP_409_CONFLICT, "Clerk has not confirmed this")  # Clerk tries again later
    await crud.retire_account(session, user)


@redirect_router.get("/health", include_in_schema=False)
async def health() -> dict[str, str]:
    return {"status": "ok"}


@redirect_router.get(
    "/{short_code}",
    status_code=status.HTTP_302_FOUND,
    response_class=RedirectResponse,
    responses={404: {"model": ErrorResponse}},
)
async def redirect(
    short_code: Annotated[str, Path(pattern=ALIAS_PATTERN)], request: Request, session: SessionDep, settings: SettingsDep
) -> RedirectResponse:
    agent = request.headers.get("user-agent", "")
    if visitor.is_bot(agent):  # link previews are sent on like anyone, but are not clicks
        long_url = await crud.resolve(session, short_code)
    else:
        sent_from = visitor.source(request.headers.get("referer", ""))
        long_url = await crud.resolve_and_count(session, short_code, sent_from, visitor.device(agent))
    if long_url is None:
        # People clicking a dead link get the site's not-found page; API clients keep the JSON 404.
        if "text/html" in request.headers.get("accept", ""):
            target = f"{settings.frontend_url.rstrip('/')}/not-found?code={short_code}"
            return RedirectResponse(target, status_code=status.HTTP_302_FOUND, headers={"Cache-Control": "no-store"})
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Short link not found or expired")
    # 302 (not 301) so browsers don't cache the hop and every click reaches us for analytics.
    return RedirectResponse(long_url, status_code=status.HTTP_302_FOUND, headers={"Cache-Control": "no-store"})
