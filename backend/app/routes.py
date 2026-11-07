"""HTTP layer: request parsing, status codes and response shaping. No SQL here."""

import math
from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Path, Query, Request, status
from fastapi.responses import RedirectResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app import crud
from app.config import Settings, get_settings
from app.database import get_session
from app.models import URL
from app.ratelimit import SlidingWindowLimiter
from app.schemas import ALIAS_PATTERN, AnalyticsResponse, ErrorResponse, ShortenRequest, URLResponse

SessionDep = Annotated[AsyncSession, Depends(get_session)]
SettingsDep = Annotated[Settings, Depends(get_settings)]

api_router = APIRouter(prefix="/api/v1", tags=["api"])
redirect_router = APIRouter(tags=["redirect"])

shorten_limiter = SlidingWindowLimiter(get_settings().shorten_rate_limit, window=60)


async def limit_shorten(request: Request) -> None:
    # request.client is the real client only when uvicorn runs with --proxy-headers behind a trusted proxy.
    retry_after = shorten_limiter.hit(request.client.host if request.client else "unknown")
    if retry_after is not None:
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            "Too many requests, retry after the Retry-After header",
            headers={"Retry-After": str(math.ceil(retry_after))},
        )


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


@api_router.post(
    "/shorten",
    response_model=URLResponse,
    status_code=status.HTTP_201_CREATED,
    responses={409: {"model": ErrorResponse}, 429: {"model": ErrorResponse}, 503: {"model": ErrorResponse}},
    dependencies=[Depends(limit_shorten)],
)
async def shorten(payload: ShortenRequest, session: SessionDep, settings: SettingsDep) -> URLResponse:
    try:
        url = await crud.create_url(
            session,
            long_url=str(payload.long_url),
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


@api_router.get("/analytics", response_model=AnalyticsResponse)
async def analytics(
    session: SessionDep,
    settings: SettingsDep,
    # Required: the API only reports on codes the caller already holds; it never lists other people's links.
    codes: Annotated[list[str], Query(min_length=1, max_length=100, description="Short codes to report on")],
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> AnalyticsResponse:
    urls = await crud.list_urls(session, short_codes=codes, limit=limit, offset=offset)
    items = [to_response(u, settings) for u in urls]
    return AnalyticsResponse(items=items, total_clicks=sum(i.click_count for i in items))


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
    long_url = await crud.resolve_and_count(session, short_code)
    if long_url is None:
        # People clicking a dead link get the site's not-found page; API clients keep the JSON 404.
        if "text/html" in request.headers.get("accept", ""):
            target = f"{settings.frontend_url.rstrip('/')}/not-found?code={short_code}"
            return RedirectResponse(target, status_code=status.HTTP_302_FOUND, headers={"Cache-Control": "no-store"})
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Short link not found or expired")
    # 302 (not 301) so browsers don't cache the hop and every click reaches us for analytics.
    return RedirectResponse(long_url, status_code=status.HTTP_302_FOUND, headers={"Cache-Control": "no-store"})
