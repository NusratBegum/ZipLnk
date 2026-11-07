"""Async engine, session factory and FastAPI session dependency."""

from collections.abc import AsyncIterator

from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker, create_async_engine
from sqlmodel import SQLModel

from app.config import get_settings


def build_engine(url: str, echo: bool = False) -> AsyncEngine:
    if url.startswith("sqlite"):
        return create_async_engine(url, echo=echo, connect_args={"check_same_thread": False})
    # Postgres (e.g. Supabase): pre-ping drops dead pooled connections after idle timeouts.
    return create_async_engine(url, echo=echo, pool_size=20, max_overflow=10, pool_pre_ping=True)


_settings = get_settings()
engine: AsyncEngine = build_engine(_settings.database_url, _settings.db_echo)
SessionLocal = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)


async def init_db(target: AsyncEngine = engine) -> None:
    # shortcut: create_all instead of migrations, switch to Alembic once the schema changes in prod.
    import app.models  # noqa: F401  registers tables on SQLModel.metadata

    async with target.begin() as conn:
        await conn.run_sync(SQLModel.metadata.create_all)


async def get_session() -> AsyncIterator[AsyncSession]:
    async with SessionLocal() as session:
        yield session
