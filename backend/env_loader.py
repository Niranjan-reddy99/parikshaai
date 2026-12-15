"""Load one local backend environment file without overriding deployed secrets."""
from __future__ import annotations

import os
from pathlib import Path

from dotenv import load_dotenv


def load_runtime_env() -> str:
    """Load the local file matching APP_ENV; real process variables always win."""
    app_env = os.getenv("APP_ENV", "development").strip().lower()
    project_root = Path(__file__).resolve().parents[1]
    filename = {
        "staging": ".env.staging.local",
        "production": ".env.production.local",
        "prod": ".env.production.local",
    }.get(app_env, ".env.development.local")
    dotenv_path = project_root / filename
    if dotenv_path.exists():
        load_dotenv(dotenv_path=dotenv_path, override=False)
    return app_env
