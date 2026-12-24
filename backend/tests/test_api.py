import asyncio
import time
from collections.abc import AsyncIterator
from datetime import datetime, timedelta
from pathlib import Path

import httpx
import jwt
import pytest
from clerk_backend_api.security import verifytoken
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from httpx import ASGITransport, AsyncClient
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app import auth, crud, routes
from app.config import Settings, get_settings
from app.database import build_engine, get_session, init_db
from app.main import app
from app.models import utcnow
from app.ratelimit import SlidingWindowLimiter

SITE = "http://localhost:5173"
SIGNING_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
PUBLIC_PEM = SIGNING_KEY.public_key().public_bytes(
    serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo
).decode()


def as_user(user: str, key: rsa.RSAPrivateKey = SIGNING_KEY, **claims: object) -> dict[str, str]:
    """Headers carrying a session token shaped like Clerk's, signed with this run's own key."""
    now = int(time.time())
    payload = {"sub": user, "azp": SITE, "iat": now, "nbf": now, "exp": now + 60, **claims}
    token = jwt.encode(payload, key, algorithm="RS256", headers={"cat": "cl_B7d4PD111AAA"})
    return {"Authorization": f"Bearer {token}"}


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
    app.dependency_overrides[get_settings] = lambda: Settings(
        _env_file=None, clerk_jwt_key=PUBLIC_PEM, clerk_secret_key="sk_test_placeholder", cors_origins=[SITE]
    )
    for limiter in (routes.shorten_limiter, auth.key_limiter):
        limiter.hits.clear()  # each test starts with a fresh rate-limit budget
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test", headers=as_user("user_ana")) as c:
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

    assert (await client.get("/api/v1/links")).json()["items"][0]["click_count"] == 3


async def test_concurrent_clicks_are_not_lost(client: AsyncClient) -> None:
    code = (await client.post("/api/v1/shorten", json={"long_url": "https://example.com"})).json()["short_code"]
    await asyncio.gather(*(client.get(f"/{code}") for _ in range(20)))
    assert (await client.get("/api/v1/links")).json()["items"][0]["click_count"] == 20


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
        {"long_url": "https://example.com/" + "ব" * 300},  # 9 characters each once encoded
        {"long_url": "http://localhost:8000/abc"},
        {"long_url": "https://example.com", "custom_alias": "no/slash"},
        {"long_url": "https://example.com", "custom_alias": "api"},
        {"long_url": "https://example.com", "custom_alias": "app"},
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


async def test_browser_404_goes_to_site_page_api_keeps_json(client: AsyncClient) -> None:
    browser = await client.get("/zzzzzz", headers={"Accept": "text/html,application/xhtml+xml"})
    assert browser.status_code == 302
    assert browser.headers["location"].endswith("/not-found?code=zzzzzz")
    api = await client.get("/zzzzzz", headers={"Accept": "application/json"})
    assert api.status_code == 404 and api.json()["detail"] == "Short link not found or expired"


async def test_shorten_is_rate_limited(client: AsyncClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(routes.shorten_limiter, "limit", 2)
    for _ in range(2):
        assert (await client.post("/api/v1/shorten", json={"long_url": "https://example.com"})).status_code == 201
    blocked = await client.post("/api/v1/shorten", json={"long_url": "https://example.com"})
    assert blocked.status_code == 429
    assert 1 <= int(blocked.headers["retry-after"]) <= 60


def test_limiter_window_slides_and_prunes() -> None:
    lim = SlidingWindowLimiter(limit=2, window=10, max_keys=1)
    assert lim.hit("a", now=0) is None and lim.hit("a", now=1) is None
    assert lim.hit("a", now=2) == pytest.approx(8)  # oldest hit (t=0) frees up at t=10
    assert lim.hit("a", now=10.5) is None  # window slid past t=0
    lim.hit("b", now=30)  # over max_keys: "a" (last hit 10.5) is stale and dropped
    assert "a" not in lim.hits and "b" in lim.hits


async def shorten(client: AsyncClient, user: str, url: str = "https://example.com", **extra: object) -> str:
    r = await client.post("/api/v1/shorten", json={"long_url": url, **extra}, headers=as_user(user))
    assert r.status_code == 201
    return r.json()["short_code"]


async def test_creation_limit_counts_per_account(client: AsyncClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(routes.shorten_limiter, "limit", 1)
    await shorten(client, "user_ana")
    await shorten(client, "user_bo")  # same network address, own budget


@pytest.mark.parametrize(
    "headers",
    [
        {"Authorization": ""},
        {"Authorization": "Bearer not-a-token"},
        as_user("user_ana", exp=int(time.time()) - 60),
        as_user("user_ana", azp="https://evil.example"),
        as_user("user_ana", key=rsa.generate_private_key(public_exponent=65537, key_size=2048)),
    ],
    ids=["missing", "garbage", "expired", "issued to another site", "forged"],
)
async def test_links_need_a_valid_sign_in(client: AsyncClient, headers: dict[str, str]) -> None:
    code = await shorten(client, "user_ana")
    link = f"/api/v1/links/{code}"
    for method, path in [("POST", "/api/v1/shorten"), ("GET", "/api/v1/links"), ("PATCH", link), ("DELETE", link)]:
        r = await client.request(method, path, headers=headers, json={"long_url": "https://example.com"})
        assert (r.status_code, r.headers["www-authenticate"]) == (401, "Bearer"), f"{method} {path}"
    assert (await client.get(f"/{code}", headers=headers)).status_code == 302  # clicking never needs an account


async def test_people_only_see_their_own_links(client: AsyncClient) -> None:
    first = await shorten(client, "user_ana", "https://example.com/1")
    second = await shorten(client, "user_ana", "https://example.com/2")
    await shorten(client, "user_bo", "https://example.com/bo")
    items = (await client.get("/api/v1/links", headers=as_user("user_ana"))).json()["items"]
    assert [i["short_code"] for i in items] == [second, first]  # newest first
    page = (await client.get("/api/v1/links", params={"limit": 1, "offset": 1}, headers=as_user("user_ana"))).json()
    assert [i["short_code"] for i in page["items"]] == [first]


async def test_links_without_an_owner_work_but_are_listed_for_nobody(
    client: AsyncClient, sessionmaker: async_sessionmaker[AsyncSession]
) -> None:
    async with sessionmaker() as s:
        code = (await crud.create_url(s, "https://example.com/old")).short_code
    assert (await client.get(f"/{code}")).status_code == 302
    assert (await client.get("/api/v1/links")).json()["items"] == []
    assert (await client.delete(f"/api/v1/links/{code}")).status_code == 404


async def test_deleting_someone_elses_link_looks_like_an_unknown_link(client: AsyncClient) -> None:
    code = await shorten(client, "user_ana")
    theirs = await client.delete(f"/api/v1/links/{code}", headers=as_user("user_bo"))
    unknown = await client.delete("/api/v1/links/zzzzzz", headers=as_user("user_bo"))
    assert (theirs.status_code, theirs.json()) == (unknown.status_code, unknown.json()) == (404, {"detail": "Link not found"})
    assert (await client.get(f"/{code}")).status_code == 302


async def test_deleted_code_stops_working_and_is_never_reused(
    client: AsyncClient, sessionmaker: async_sessionmaker[AsyncSession]
) -> None:
    await shorten(client, "user_ana", "https://example.com/private", custom_alias="printed")
    assert (await client.delete("/api/v1/links/printed", headers=as_user("user_ana"))).status_code == 204
    assert (await client.get("/printed")).status_code == 404
    assert (await client.get("/api/v1/links", headers=as_user("user_ana"))).json()["items"] == []
    again = {"long_url": "https://evil.example", "custom_alias": "printed"}
    assert (await client.post("/api/v1/shorten", json=again, headers=as_user("user_bo"))).status_code == 409
    async with sessionmaker() as s:  # nothing personal is left behind
        assert (await s.execute(text("SELECT long_url, owner_id FROM urls"))).one() == ("", None)


async def edit(client: AsyncClient, code: str, body: dict[str, object], user: str = "user_ana") -> httpx.Response:
    return await client.patch(f"/api/v1/links/{code}", json=body, headers=as_user(user))


async def test_editing_changes_only_what_was_sent(client: AsyncClient) -> None:
    code = await shorten(client, "user_ana", "https://example.com/old", expires_in_days=7)
    before = (await client.get("/api/v1/links")).json()["items"][0]
    await client.get(f"/{code}")

    r = await edit(client, code, {"long_url": "https://example.com/new"})
    assert (r.status_code, r.json()) == (200, {**before, "long_url": "https://example.com/new", "click_count": 1})
    assert (await client.get(f"/{code}")).headers["location"] == "https://example.com/new"

    r = await edit(client, code, {"expires_in_days": None})
    assert (r.json()["long_url"], r.json()["expires_at"]) == ("https://example.com/new", None)
    assert (await edit(client, code, {})).json() == r.json()


async def test_a_link_can_be_stopped_and_started_again(client: AsyncClient) -> None:
    code = await shorten(client, "user_ana")
    stopped = (await edit(client, code, {"expires_in_days": 0})).json()
    assert (await client.get(f"/{code}")).status_code == 404
    # Well in the past, so a phone whose clock runs behind doesn't show the link as still working.
    assert datetime.fromisoformat(stopped["expires_at"]) < utcnow() - timedelta(hours=12)
    assert (await edit(client, code, {"expires_in_days": 1})).status_code == 200
    assert (await client.get(f"/{code}")).status_code == 302


@pytest.mark.parametrize(
    "bad",
    [
        {"long_url": "javascript:alert(1)"},
        {"long_url": "http://localhost:8000/loop"},
        {"long_url": "https://example.com/a b"},
        {"long_url": ""},
        {"expires_in_days": -1},
        {"expires_in_days": 3651},
    ],
)
async def test_editing_validates_like_creating(client: AsyncClient, bad: dict[str, object]) -> None:
    code = await shorten(client, "user_ana", "https://example.com/safe")
    assert (await edit(client, code, bad)).status_code == 422
    assert (await client.get(f"/{code}")).headers["location"] == "https://example.com/safe"


async def test_only_the_owner_can_edit_and_deleted_links_stay_deleted(client: AsyncClient) -> None:
    code = await shorten(client, "user_ana")
    takeover = {"long_url": "https://evil.example", "expires_in_days": None}
    theirs, unknown = await edit(client, code, takeover, "user_bo"), await edit(client, "zzzzzz", takeover, "user_bo")
    assert (theirs.status_code, theirs.json()) == (unknown.status_code, unknown.json()) == (404, {"detail": "Link not found"})
    await client.delete(f"/api/v1/links/{code}")
    assert (await edit(client, code, takeover)).status_code == 404
    assert (await client.get(f"/{code}")).status_code == 404


def clerk_answers(monkeypatch: pytest.MonkeyPatch, answer: httpx.Response | Exception) -> list[httpx.Request]:
    """Stand in for Clerk's API-key endpoint, at the network layer."""
    calls: list[httpx.Request] = []

    def handle(request: httpx.Request) -> httpx.Response:
        calls.append(request)
        if isinstance(answer, Exception):
            raise answer
        return answer

    real = httpx.AsyncClient
    monkeypatch.setattr(
        verifytoken.httpx, "AsyncClient", lambda **kw: real(**{**kw, "transport": httpx.MockTransport(handle)})
    )
    return calls


API_KEY = {"Authorization": "Bearer ak_test"}


async def test_api_key_acts_as_its_user(client: AsyncClient, monkeypatch: pytest.MonkeyPatch) -> None:
    code = await shorten(client, "user_ana")
    calls = clerk_answers(monkeypatch, httpx.Response(200, json={"id": "ak_1", "subject": "user_ana"}))
    items = (await client.get("/api/v1/links", headers=API_KEY)).json()["items"]
    assert [i["short_code"] for i in items] == [code]
    assert calls[0].url.path == "/api_keys/verify"


async def test_unusable_api_keys_are_refused(client: AsyncClient, monkeypatch: pytest.MonkeyPatch) -> None:
    clerk_answers(monkeypatch, httpx.Response(404, json={}))  # revoked or made up
    assert (await client.get("/api/v1/links", headers=API_KEY)).status_code == 401
    clerk_answers(monkeypatch, httpx.Response(200, json={"id": "ak_1", "subject": "org_team"}))  # not a person's
    assert (await client.get("/api/v1/links", headers=API_KEY)).status_code == 401


def clerk_error(status: int, code: str) -> httpx.Response:
    return httpx.Response(status, json={"errors": [{"message": code, "long_message": code, "code": code}]})


NO_SUCH_USER = clerk_error(404, "resource_not_found")


def account_event(user: str, kind: str = "user.deleted") -> dict[str, object]:
    return {"type": kind, "data": {"id": user, "deleted": True, "object": "user"}}


async def test_deleting_an_account_deletes_its_links(client: AsyncClient, monkeypatch: pytest.MonkeyPatch) -> None:
    ana = [await shorten(client, "user_ana") for _ in range(2)]
    bo = await shorten(client, "user_bo")
    calls = clerk_answers(monkeypatch, NO_SUCH_USER)
    for _ in range(2):  # Clerk may deliver the same message twice
        assert (await client.post("/webhooks/clerk", json=account_event("user_ana"))).status_code == 204
    assert calls[0].url.path == "/v1/users/user_ana"
    assert [(await client.get(f"/{code}")).status_code for code in [*ana, bo]] == [404, 404, 302]
    assert (await client.get("/api/v1/links")).json()["items"] == []
    reuse = {"long_url": "https://evil.example", "custom_alias": ana[0]}
    assert (await client.post("/api/v1/shorten", json=reuse, headers=as_user("user_bo"))).status_code == 409


@pytest.mark.parametrize(
    "answer",
    [
        httpx.Response(200, json={"id": "user_ana"}),  # a forged message: the account is still there
        clerk_error(401, "clerk_key_invalid"),
        httpx.Response(404, text="no such page"),  # a proxy's 404, not Clerk's
        httpx.Response(500, text="oops"),
        httpx.ConnectError("down"),
    ],
)
async def test_links_survive_unless_clerk_confirms_the_account_is_gone(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch, answer: httpx.Response | Exception
) -> None:
    code = await shorten(client, "user_ana")
    calls = clerk_answers(monkeypatch, answer)
    # Not a 2xx, so Clerk sends a real message again later.
    assert (await client.post("/webhooks/clerk", json=account_event("user_ana"))).status_code == 409
    assert len(calls) == 1 and (await client.get(f"/{code}")).status_code == 302


async def test_other_clerk_messages_are_ignored(client: AsyncClient, monkeypatch: pytest.MonkeyPatch) -> None:
    code = await shorten(client, "user_ana")
    calls = clerk_answers(monkeypatch, NO_SUCH_USER)
    for event in (account_event("user_ana", "user.updated"), account_event("user_../ana"), account_event("sess_ana")):
        assert (await client.post("/webhooks/clerk", json=event)).status_code == 204
    assert calls == [] and (await client.get(f"/{code}")).status_code == 302


async def test_clerk_outage_is_not_reported_as_signed_out(client: AsyncClient, monkeypatch: pytest.MonkeyPatch) -> None:
    clerk_answers(monkeypatch, httpx.ConnectError("down"))
    assert (await client.get("/api/v1/links", headers=API_KEY)).status_code == 503


async def test_server_without_clerk_keys_lets_nobody_in(client: AsyncClient) -> None:
    app.dependency_overrides[get_settings] = lambda: Settings(_env_file=None, clerk_secret_key=None, clerk_jwt_key=None)
    assert (await client.get("/api/v1/links")).status_code == 503


async def test_guessing_api_keys_is_throttled(client: AsyncClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(auth.key_limiter, "limit", 1)
    calls = clerk_answers(monkeypatch, httpx.Response(404, json={}))
    codes = [(await client.get("/api/v1/links", headers=API_KEY)).status_code for _ in range(2)]
    assert codes == [401, 429] and len(calls) == 1  # the second guess never costs a Clerk check


@pytest.mark.parametrize("url", ["postgresql://u:p@db.example:6543/postgres?sslmode=require", "postgres://u:p@db.example/postgres"])
async def test_hosted_postgres_urls_use_asyncpg(url: str) -> None:
    engine = build_engine(url)  # no connection is made until first use
    assert engine.url.drivername == "postgresql+asyncpg"
    assert dict(engine.url.query) == {}
    await engine.dispose()


async def test_database_credentials_override_keeps_host() -> None:
    engine = build_engine("postgresql://postgres.ref:wrong@pooler.example:5432/postgres", user="ziplnk_app.ref", password="s3cret")
    assert (engine.url.username, engine.url.password, engine.url.host) == ("ziplnk_app.ref", "s3cret", "pooler.example")
    await engine.dispose()
