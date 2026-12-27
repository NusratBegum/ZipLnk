"""Request/response contracts. All untrusted input is validated here, before it reaches the DB."""

import re
from datetime import date, datetime
from typing import Annotated

from pydantic import AfterValidator, AnyHttpUrl, BaseModel, BeforeValidator, ConfigDict, Field, field_validator

from app.config import get_settings

ALIAS_PATTERN = r"^[A-Za-z0-9_-]{3,32}$"
# Paths the app already serves; an alias with these names would be unreachable or shadow them.
# Includes the frontend routes (app, reference, not-found) so site and API can share one domain.
RESERVED_ALIASES: frozenset[str] = frozenset(
    {"api", "docs", "redoc", "openapi.json", "health", "static", "admin", "app", "reference", "privacy", "not-found"}
)
_CONTROL_OR_SPACE = re.compile(r"[\s\x00-\x1f\x7f]")


def reject_unsafe_raw_url(value: object) -> object:
    if not isinstance(value, str):
        raise ValueError("long_url must be a string")
    value = value.strip()
    if len(value) > 2048:
        raise ValueError("URL is longer than 2048 characters")
    if _CONTROL_OR_SPACE.search(value):
        raise ValueError("URL must not contain whitespace or control characters")
    return value


def reject_unusable_url(value: AnyHttpUrl) -> AnyHttpUrl:
    # Non-English letters grow up to nine times when encoded, and the encoded form is what gets stored.
    if len(str(value)) > 2048:
        raise ValueError("URL is longer than 2048 characters once encoded")
    own_host = AnyHttpUrl(get_settings().base_url).host
    if value.host == own_host:
        raise ValueError("Cannot shorten a ZipLnk URL (it would redirect to itself)")
    return value


# Every destination goes through these checks, when a link is made and when it is edited.
LongUrl = Annotated[AnyHttpUrl, BeforeValidator(reject_unsafe_raw_url), AfterValidator(reject_unusable_url)]


class ShortenRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    long_url: Annotated[LongUrl, Field(description="http(s) URL to shorten")]
    custom_alias: Annotated[str | None, Field(default=None, pattern=ALIAS_PATTERN)] = None
    expires_in_days: Annotated[int | None, Field(default=None, ge=1, le=3650)] = None

    @field_validator("custom_alias")
    @classmethod
    def reject_reserved(cls, value: str | None) -> str | None:
        if value is not None and value.lower() in RESERVED_ALIASES:
            raise ValueError(f"'{value}' is a reserved word")
        return value


class UpdateLinkRequest(BaseModel):
    """Only the fields that are sent change."""

    long_url: Annotated[LongUrl | None, Field(description="New destination")] = None
    expires_in_days: Annotated[
        int | None, Field(ge=0, le=3650, description="Days from now. 0 stops the link, null means it never expires")
    ] = None


class URLResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    long_url: str
    short_code: str
    short_url: str
    click_count: int
    created_at: datetime
    expires_at: datetime | None


class LinksResponse(BaseModel):
    items: list[URLResponse]


class DayClicks(BaseModel):
    day: date
    clicks: int


class NamedClicks(BaseModel):
    name: str
    clicks: int


class StatsResponse(BaseModel):
    """The last 30 days (UTC), oldest first."""

    clicks: int
    days: list[DayClicks]
    sources: list[NamedClicks]
    devices: list[NamedClicks]


class ClerkEvent(BaseModel):
    """The parts of a Clerk webhook message we read."""

    type: str
    data: dict[str, object]


class ErrorResponse(BaseModel):
    detail: str
