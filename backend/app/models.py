"""Database tables."""

from datetime import UTC, date, datetime

from sqlalchemy import Column, DateTime, Index
from sqlmodel import Field, SQLModel


def utcnow() -> datetime:
    return datetime.now(UTC)


class URL(SQLModel, table=True):
    __tablename__ = "urls"
    __table_args__ = (Index("ix_urls_owner_created", "owner_id", "created_at"),)

    id: int | None = Field(default=None, primary_key=True)
    long_url: str = Field(max_length=2048)
    # Unique index: the redirect path is a single indexed lookup, and the DB rejects duplicates atomically.
    short_code: str = Field(max_length=32, unique=True, index=True)
    # Clerk user id. Empty on links made before accounts existed, and on deleted ones.
    owner_id: str | None = Field(default=None, max_length=64)
    click_count: int = Field(default=0, ge=0)
    created_at: datetime = Field(default_factory=utcnow, sa_column=Column(DateTime(timezone=True), nullable=False))
    expires_at: datetime | None = Field(default=None, sa_column=Column(DateTime(timezone=True), nullable=True))


class LinkClicks(SQLModel, table=True):
    """Daily totals: one row per link, day, site and kind of device. Nothing is stored per click."""

    __tablename__ = "link_clicks"

    url_id: int = Field(primary_key=True, foreign_key="urls.id")
    day: date = Field(primary_key=True)  # UTC
    source: str = Field(primary_key=True, max_length=100)
    device: str = Field(primary_key=True, max_length=8)
    clicks: int
