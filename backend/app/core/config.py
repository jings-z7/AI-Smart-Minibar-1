"""Application configuration with environment separation (development / test / production)."""

from functools import lru_cache
from typing import Literal
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    APP_NAME: str = "AI Smart Minibar"
    APP_VERSION: str = "1.0.0-phase1"
    APP_ENV: Literal["development", "test", "production"] = "development"
    DEBUG: bool = True
    API_V1_PREFIX: str = "/api/v1"

    SECRET_KEY: str = "dev-only-change-this-secret-key-in-production-32bytes-min"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 30
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7
    MFA_ISSUER_NAME: str = "AI Smart Minibar"

    DATABASE_URL: str = "sqlite:///./ai_smart_minibar.db"
    REDIS_URL: str = "redis://localhost:6379/0"
    CORS_ORIGINS: str = "http://localhost:3000,http://127.0.0.1:3000"

    AUTH_PROVIDER_MODE: Literal["native", "keycloak"] = "native"
    KEYCLOAK_SERVER_URL: str = ""
    KEYCLOAK_REALM: str = "ai-smart-minibar"

    IOT_MQTT_MODE: Literal["sandbox", "production"] = "sandbox"
    MQTT_BROKER_HOST: str = "localhost"
    MQTT_BROKER_PORT: int = 1883

    PAYMENT_PROVIDER_MODE: Literal["sandbox", "production"] = "sandbox"
    AI_ENGINE_MODE: Literal["sandbox", "production"] = "sandbox"
    ERP_SYNC_MODE: Literal["sandbox", "production"] = "sandbox"
    PMS_SYNC_MODE: Literal["sandbox", "production"] = "sandbox"

    RATE_LIMIT_LOGIN_PER_MINUTE: int = 20
    RATE_LIMIT_API_PER_MINUTE: int = 180
    MAX_FAILED_LOGIN_ATTEMPTS: int = 5
    LOCKOUT_MINUTES: int = 15

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def cors_origins_list(self) -> list[str]:
        return [origin.strip() for origin in self.CORS_ORIGINS.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
