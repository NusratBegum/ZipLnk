"""Who is calling: turns a Clerk session token (the site) or personal API key (scripts) into a user id."""

from typing import Annotated

from clerk_backend_api import Clerk
from clerk_backend_api.models import ClerkErrors
from clerk_backend_api.security import (
    AuthenticateRequestOptions,
    AuthErrorReason,
    TokenVerificationErrorReason,
    authenticate_request_async,
)
from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.config import Settings, get_settings
from app.ratelimit import SlidingWindowLimiter, enforce

# auto_error off: we answer 401 ourselves. Requiring the header also means a cookie alone never signs anyone in.
bearer = HTTPBearer(auto_error=False, description="Session token, or an API key from your account panel")
# API keys and deleted accounts are checked with Clerk over the network, so guesses are throttled before that.
key_limiter = SlidingWindowLimiter(60, window=60)

# Our side or Clerk's is broken; telling people they are signed out would send them round in circles.
UNAVAILABLE = {
    AuthErrorReason.SECRET_KEY_MISSING,
    TokenVerificationErrorReason.JWK_FAILED_TO_LOAD,
    TokenVerificationErrorReason.JWK_REMOTE_INVALID,
    TokenVerificationErrorReason.SERVER_ERROR,
}


async def current_user(
    request: Request,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> str:
    unauthorized = HTTPException(
        status.HTTP_401_UNAUTHORIZED, "Sign in to use ZipLnk", headers={"WWW-Authenticate": "Bearer"}
    )
    if credentials is None:
        raise unauthorized
    if credentials.credentials.startswith("ak_"):
        enforce(key_limiter, request.client.host if request.client else "unknown")

    state = await authenticate_request_async(
        request,
        AuthenticateRequestOptions(
            secret_key=settings.clerk_secret_key,
            jwt_key=settings.clerk_jwt_key,
            authorized_parties=settings.cors_origins,  # tokens issued to any other site are refused
            accepts_token=["session_token", "api_key"],
        ),
    )
    if state.reason in UNAVAILABLE:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Sign-in is unavailable, retry")
    claims = state.payload or {}
    user = claims.get("sub") or claims.get("subject")  # session token, API key
    if not state.is_signed_in or not str(user).startswith("user_"):
        raise unauthorized
    return str(user)


async def account_is_gone(user_id: str, settings: Settings) -> bool:
    """True only when Clerk itself says there is no such user. Any other answer, or none, is a no."""
    try:
        async with Clerk(bearer_auth=settings.clerk_secret_key) as clerk:
            await clerk.users.get_async(user_id=user_id, retries=None, timeout_ms=5_000)
    except ClerkErrors as exc:
        return exc.status_code == 404
    except Exception:
        return False
    return False


CurrentUser = Annotated[str, Depends(current_user)]
