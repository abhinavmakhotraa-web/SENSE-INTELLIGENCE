from functools import lru_cache
from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_name: str = "SENSE INTELLIGENCE API"
    app_version: str = "0.1.0"
    api_v1_prefix: str = "/api/v1"
    environment: str = "development"
    database_url: str = "sqlite:///./sense_intelligence.db"
    jwt_secret_key: str = "development-only-change-this-secret-before-deployment-2026"
    jwt_issuer: str = "sense-intelligence"
    access_token_expire_minutes: int = 30
    cors_origins: list[str] = ["http://localhost:5173", "http://127.0.0.1:5173"]
    gemini_api_key: str = ""
    gemini_model: str = "gemini-3.8-flash"
    ai_request_timeout_seconds: int = 15
    brevo_api_key: str = ""
    email_from: str = "SENSE INTELLIGENCE <no-reply@example.com>"
    frontend_url: str = "http://localhost:5173"
    public_registration_enabled: bool = True
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    @model_validator(mode="after")
    def validate_production_secrets(self):
        if self.environment.lower() == "production":
            if len(self.jwt_secret_key) < 32 or self.jwt_secret_key.startswith("development-only"):
                raise ValueError("Production requires a unique JWT_SECRET_KEY of at least 32 characters.")
            if self.database_url.startswith("sqlite"):
                raise ValueError("Production must use PostgreSQL or another supported server database.")
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
