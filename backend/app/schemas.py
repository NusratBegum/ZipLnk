"""Request/response contracts. All untrusted input is validated here, before it reaches the DB."""

import re
from datetime import datetime
from typing import Annotated

from pydantic import AnyHttpUrl, BaseModel, ConfigDict, Field, field_validator

from app.config import get_settings

ALIAS_PATTERN = r"^[A-Za-z0-9_-]{3,32}$"
# Paths the app already serves; an alias with these names would be unreachable or shadow them.
# Includes the frontend routes (app, reference, not-found) so site and API can share one domain.
RESERVED_ALIASES: frozenset[str] = frozenset(
    {"api", "docs", "redoc", "openapi.json", "health", "static", "admin", "app", "reference", "not-found"}
)
_CONTROL_OR_SPACE = re.compile(r"[\s\x00-\x1f\x7f]")


class ShortenRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    long_url: Annotated[AnyHttpUrl, Field(description="http(s) URL to shorten")]
    custom_alias: Annotated[str | None, Field(default=None, pattern=ALIAS_PATTERN)] = None
    expires_in_days: Annotated[int | None, Field(default=None, ge=1, le=3650)] = None

    @field_validator("long_url", mode="before")
    @classmethod
    def reject_unsafe_raw_url(cls, value: object) -> object:
        if not isinstance(value, str):
            raise ValueError("long_url must be a string")
        value = value.strip()
        if len(value) > 2048:
            raise ValueError("URL is longer than 2048 characters")
        if _CONTROL_OR_SPACE.search(value):
            raise ValueError("URL must not contain whitespace or control characters")
        return value

    @field_validator("long_url")
    @classmethod
    def reject_self_links(cls, value: AnyHttpUrl) -> AnyHttpUrl:
        own_host = AnyHttpUrl(get_settings().base_url).host
        if value.host == own_host:
            raise ValueError("Cannot shorten a ZipLnk URL (it would redirect to itself)")
        return value

    @field_validator("custom_alias")
    @classmethod
    def reject_reserved(cls, value: str | None) -> str | None:
        if value is not None and value.lower() in RESERVED_ALIASES:
            raise ValueError(f"'{value}' is a reserved word")
        return value


class URLResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    long_url: str
    short_code: str
    short_url: str
    click_count: int
    created_at: datetime
    expires_at: datetime | None


class AnalyticsResponse(BaseModel):
    items: list[URLResponse]
    total_clicks: int


class ErrorResponse(BaseModel):
    detail: str
