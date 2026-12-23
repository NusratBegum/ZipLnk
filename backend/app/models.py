"""Database tables."""

from datetime import UTC, datetime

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
