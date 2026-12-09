from __future__ import annotations

import json
import logging
import os
import secrets
from functools import lru_cache
from typing import Any

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field


class Settings(BaseModel):
    app_name: str = "Bharat AI Sovereign Open-Weight Backend"
    environment: str = Field(default_factory=lambda: os.getenv("APP_ENV", "development"))
    database_url: str = Field(default_factory=lambda: os.getenv("DATABASE_URL", ""))
    redis_url: str = Field(default_factory=lambda: os.getenv("REDIS_URL", "redis://localhost:6379/0"))
    jwt_secret_key: str = Field(
        default_factory=lambda: os.getenv("JWT_SECRET_KEY") or secrets.token_urlsafe(48)
    )
    jwt_algorithm: str = "HS256"
    allowed_origins: list[str] = Field(
        default_factory=lambda: [
            origin.strip()
            for origin in os.getenv("CORS_ALLOWED_ORIGINS", "http://localhost:3000").split(",")
            if origin.strip()
        ]
    )
    ollama_base_url: str = Field(default_factory=lambda: os.getenv("OLLAMA_BASE_URL", "http://127.0.0.1:11434"))
    vllm_base_url: str = Field(default_factory=lambda: os.getenv("VLLM_BASE_URL", "http://127.0.0.1:8000"))
    comfyui_base_url: str = Field(default_factory=lambda: os.getenv("COMFYUI_BASE_URL", "http://127.0.0.1:8188"))
    whisper_base_url: str = Field(default_factory=lambda: os.getenv("WHISPER_BASE_URL", "http://127.0.0.1:8001"))
    tts_base_url: str = Field(default_factory=lambda: os.getenv("TTS_BASE_URL", "http://127.0.0.1:8880"))
    searxng_base_url: str = Field(default_factory=lambda: os.getenv("SEARXNG_BASE_URL", ""))
    storage_root: str = Field(default_factory=lambda: os.getenv("BHARAT_STORAGE_DIR", "/tmp/bharat-storage"))


@lru_cache
def get_settings() -> Settings:
    return Settings()


class JsonLogFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        payload: dict[str, Any] = {
            "timestamp": self.formatTime(record, self.datefmt),
            "level": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
        }
        if record.exc_info:
            payload["exception"] = self.formatException(record.exc_info)
        return json.dumps(payload)


def configure_logging() -> logging.Logger:
    handler = logging.StreamHandler()
    handler.setFormatter(JsonLogFormatter())
    root = logging.getLogger("bharat_ai")
    root.setLevel(logging.INFO)
    root.handlers = [handler]
    return root


class DomainError(Exception):
    def __init__(self, message: str, status_code: int = 400) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code


def register_exception_handlers(app: FastAPI) -> None:
    logger = logging.getLogger("bharat_ai.errors")

    @app.exception_handler(DomainError)
    async def handle_domain_error(_request: Request, exc: DomainError) -> JSONResponse:
        return JSONResponse(status_code=exc.status_code, content={"error": exc.message})

    @app.exception_handler(Exception)
    async def handle_unexpected_error(_request: Request, exc: Exception) -> JSONResponse:
        logger.exception("Unhandled server error: %s", exc)
        return JSONResponse(
            status_code=500,
            content={"error": "Internal server error. Check structured logs for details."},
        )
