"""Async engine, session factory and FastAPI session dependency."""

from collections.abc import AsyncIterator
from uuid import uuid4

from sqlalchemy import make_url
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker, create_async_engine
from sqlmodel import SQLModel

from app.config import get_settings


def build_engine(url: str, echo: bool = False, user: str | None = None, password: str | None = None) -> AsyncEngine:
    if url.startswith("sqlite"):
        return create_async_engine(url, echo=echo, connect_args={"check_same_thread": False})
    # Hosted Postgres (Supabase via FastAPI Cloud) hands out libpq URLs: switch to asyncpg and keep
    # only the SSL mode, because asyncpg rejects the other libpq query options.
    pg = make_url(url)
    if user:
        pg = pg.set(username=user)
    if password:
        pg = pg.set(password=password)
    ssl = pg.query.get("sslmode") or pg.query.get("ssl")
    connect_args: dict[str, object] = {
        "timeout": 10,  # fail a request in seconds, not minutes, when the database is unreachable (e.g. paused)
        # Supabase's pooler can run in transaction mode, where prepared statements can't be reused.
        "statement_cache_size": 0,
        "prepared_statement_name_func": lambda: f"__asyncpg_{uuid4()}__",
    }
    if ssl:
        connect_args["ssl"] = ssl
    # pre-ping drops dead pooled connections after idle timeouts.
    return create_async_engine(
        pg.set(drivername="postgresql+asyncpg", query={}),
        echo=echo, pool_size=20, max_overflow=10, pool_pre_ping=True, connect_args=connect_args,
    )


_settings = get_settings()
engine: AsyncEngine = build_engine(
    _settings.database_url, _settings.db_echo, _settings.database_user, _settings.database_password
)
SessionLocal = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)


async def init_db(target: AsyncEngine = engine) -> None:
    # Creates missing tables only (local SQLite, tests). Changes to the live table are the SQL files in
    # supabase/migrations: the API's own database login may not alter tables.
    import app.models  # noqa: F401  registers tables on SQLModel.metadata

    async with target.begin() as conn:
        await conn.run_sync(SQLModel.metadata.create_all)


async def get_session() -> AsyncIterator[AsyncSession]:
    async with SessionLocal() as session:
        yield session
