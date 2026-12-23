"""Application settings loaded from environment variables (and an optional .env file)."""

from functools import lru_cache

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_name: str = "ZipLnk"
    database_url: str = "sqlite+aiosqlite:///./ziplnk.db"
    # Override the credentials in DATABASE_URL but keep its host. Production connects as the least-privilege
    # ziplnk_api login, so its password can be a secret of its own while DATABASE_URL stays readable.
    database_user: str | None = None
    database_password: str | None = None
    # Clerk: the secret key checks personal API keys and fetches the signing keys for session tokens.
    clerk_secret_key: str | None = None
    # Optional PEM public key: checks session tokens without that fetch.
    clerk_jwt_key: str | None = None
    base_url: str = "http://localhost:8000"
    # Marketing site + app; browsers that hit an unknown short code are sent to its /not-found page.
    frontend_url: str = "http://localhost:5173"
    # Sites allowed to call the API; session tokens issued to any other site are refused too.
    cors_origins: list[str] = Field(default_factory=lambda: ["http://localhost:5173"])
    short_code_length: int = Field(default=6, ge=4, le=16)
    max_code_attempts: int = Field(default=5, ge=1)
    db_echo: bool = False
    shorten_rate_limit: int = Field(default=30, ge=1, description="links one account may create per minute")


@lru_cache
def get_settings() -> Settings:
    return Settings()
