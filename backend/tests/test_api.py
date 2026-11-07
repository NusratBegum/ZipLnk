import asyncio
from collections.abc import AsyncIterator
from datetime import timedelta
from pathlib import Path

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app import crud
from app.database import build_engine, get_session, init_db
from app.main import app
from app.models import utcnow


@pytest.fixture
async def sessionmaker(tmp_path: Path) -> AsyncIterator[async_sessionmaker[AsyncSession]]:
    engine = build_engine(f"sqlite+aiosqlite:///{tmp_path / 'test.db'}")
    await init_db(engine)
    yield async_sessionmaker(engine, expire_on_commit=False)
    await engine.dispose()


@pytest.fixture
async def client(sessionmaker: async_sessionmaker[AsyncSession]) -> AsyncIterator[AsyncClient]:
    async def override() -> AsyncIterator[AsyncSession]:
        async with sessionmaker() as s:
            yield s

    app.dependency_overrides[get_session] = override
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c
    app.dependency_overrides.clear()


async def test_database_connection(sessionmaker: async_sessionmaker[AsyncSession]) -> None:
    async with sessionmaker() as s:
        assert (await s.execute(text("SELECT 1"))).scalar_one() == 1


async def test_shorten_redirect_and_count(client: AsyncClient) -> None:
    r = await client.post("/api/v1/shorten", json={"long_url": "https://example.com/a?b=1"})
    assert r.status_code == 201
    body = r.json()
    assert len(body["short_code"]) == 6 and body["click_count"] == 0

    for _ in range(3):
        hop = await client.get(f"/{body['short_code']}")
        assert hop.status_code == 302
        assert hop.headers["location"] == "https://example.com/a?b=1"

    stats = (await client.get("/api/v1/analytics", params={"codes": body["short_code"]})).json()
    assert stats["items"][0]["click_count"] == 3 and stats["total_clicks"] == 3


async def test_concurrent_clicks_are_not_lost(client: AsyncClient) -> None:
    code = (await client.post("/api/v1/shorten", json={"long_url": "https://example.com"})).json()["short_code"]
    await asyncio.gather(*(client.get(f"/{code}") for _ in range(20)))
    stats = (await client.get("/api/v1/analytics", params={"codes": code})).json()
    assert stats["items"][0]["click_count"] == 20


async def test_custom_alias_conflict_returns_409(client: AsyncClient) -> None:
    payload = {"long_url": "https://example.com", "custom_alias": "my-link"}
    assert (await client.post("/api/v1/shorten", json=payload)).status_code == 201
    dup = await client.post("/api/v1/shorten", json=payload)
    assert dup.status_code == 409 and "taken" in dup.json()["detail"]


@pytest.mark.parametrize(
    "bad",
    [
        {"long_url": "javascript:alert(1)"},
        {"long_url": "ftp://example.com"},
        {"long_url": "https://exa mple.com"},
        {"long_url": "https://example.com/" + "a" * 2100},
        {"long_url": "http://localhost:8000/abc"},
        {"long_url": "https://example.com", "custom_alias": "no/slash"},
        {"long_url": "https://example.com", "custom_alias": "api"},
        {"long_url": "https://example.com", "custom_alias": "ab"},
    ],
)
async def test_rejects_malicious_or_invalid_input(client: AsyncClient, bad: dict[str, str]) -> None:
    assert (await client.post("/api/v1/shorten", json=bad)).status_code == 422


async def test_unknown_code_is_404(client: AsyncClient) -> None:
    assert (await client.get("/zzzzzz")).status_code == 404


async def test_expired_link_is_404(sessionmaker: async_sessionmaker[AsyncSession]) -> None:
    async with sessionmaker() as s:
        url = await crud.create_url(s, "https://example.com", expires_in_days=1)
        assert await crud.resolve_and_count(s, url.short_code) == "https://example.com"
        assert await crud.resolve_and_count(s, url.short_code, now=utcnow() + timedelta(days=2)) is None


async def test_random_collision_retries_with_new_code(
    sessionmaker: async_sessionmaker[AsyncSession], monkeypatch: pytest.MonkeyPatch
) -> None:
    codes = iter(["AAAAAA", "AAAAAA", "BBBBBB"])
    monkeypatch.setattr(crud, "generate_short_code", lambda length=6: next(codes))
    async with sessionmaker() as s:
        assert (await crud.create_url(s, "https://a.com")).short_code == "AAAAAA"
        assert (await crud.create_url(s, "https://b.com")).short_code == "BBBBBB"


async def test_collision_exhaustion_raises(
    sessionmaker: async_sessionmaker[AsyncSession], monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(crud, "generate_short_code", lambda length=6: "SAME00")
    async with sessionmaker() as s:
        await crud.create_url(s, "https://a.com")
        with pytest.raises(crud.CodeSpaceExhaustedError):
            await crud.create_url(s, "https://b.com", max_attempts=3)


def test_base62_code_shape() -> None:
    code = crud.generate_short_code(6)
    assert len(code) == 6 and set(code) <= set(crud.BASE62_ALPHABET)
