"""Application settings.

Values can be overridden with environment variables or a local ``.env`` file
(see ``.env.example``). Nothing secret should ever be committed to git.
"""
import os
from datetime import timedelta

try:  # python-dotenv is optional – the app still runs without it
    from dotenv import load_dotenv

    load_dotenv()
except ImportError:  # pragma: no cover
    pass


def _flag(name: str, default: str) -> bool:
    return os.getenv(name, default).strip().lower() in {"1", "true", "yes", "on"}


class Config:
    APP_NAME = "ExamFlow"

    SECRET_KEY = os.getenv("SECRET_KEY", "dev-only-secret-key-change-me-before-deploying")
    JWT_SECRET_KEY = os.getenv("JWT_SECRET_KEY", SECRET_KEY)
    JWT_ACCESS_TOKEN_EXPIRES = timedelta(hours=int(os.getenv("TOKEN_TTL_HOURS", "12")))

    # A relative SQLite path is stored inside the Flask ``instance/`` folder.
    SQLALCHEMY_DATABASE_URI = os.getenv("DATABASE_URL", "sqlite:///examflow.db")
    SQLALCHEMY_TRACK_MODIFICATIONS = False

    # Always re-validate static files so front-end edits show up immediately.
    SEND_FILE_MAX_AGE_DEFAULT = 0

    # Demo mode enables the one-click "try as ..." buttons on the sign-in page.
    DEMO_MODE = _flag("DEMO_MODE", "true")
    # Fill an empty database with realistic sample data on first start.
    AUTO_SEED = _flag("AUTO_SEED", "true")

    DEMO_ACCOUNTS = {
        "admin": "admin@examflow.test",
        "examiner": "meera.krishnan@examflow.test",
        "student": "aarav.sharma@examflow.test",
    }


class TestConfig(Config):
    TESTING = True
    SQLALCHEMY_DATABASE_URI = "sqlite://"
    AUTO_SEED = False
    DEMO_MODE = True
    SECRET_KEY = "test-secret-key-long-enough-for-hmac-sha256-signing"
    JWT_SECRET_KEY = SECRET_KEY
