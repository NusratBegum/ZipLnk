"""Application settings loaded from environment variables (and an optional .env file)."""

from functools import lru_cache

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_name: str = "ZipLnk"
    database_url: str = "sqlite+aiosqlite:///./ziplnk.db"
    base_url: str = "http://localhost:8000"
    cors_origins: list[str] = Field(default_factory=lambda: ["http://localhost:5173"])
    short_code_length: int = Field(default=6, ge=4, le=16)
    max_code_attempts: int = Field(default=5, ge=1)
    db_echo: bool = False


@lru_cache
def get_settings() -> Settings:
    return Settings()
