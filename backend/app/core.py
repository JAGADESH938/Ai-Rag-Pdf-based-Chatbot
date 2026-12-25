import os
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
UPLOAD_DIR = BASE_DIR / "uploads"
CHROMA_DIR = BASE_DIR / "chroma_db"

load_dotenv(BASE_DIR / ".env")

OPENAI_API_KEY = os.getenv("OPENAI_API_KEY", "").strip()
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "").strip()
GEMINI_CHAT_MODEL = os.getenv("GEMINI_CHAT_MODEL", "gemini-3.5-flash-lite").strip()
GEMINI_EMBEDDING_MODEL = os.getenv(
    "GEMINI_EMBEDDING_MODEL", "models/gemini-embedding-001"
).strip()

FRONTEND_ORIGIN = os.getenv("FRONTEND_ORIGIN", "http://localhost:3000").strip()
ALLOWED_ORIGINS = list(
    dict.fromkeys(
        [
            origin
            for origin in [
                FRONTEND_ORIGIN,
                "http://localhost:3000",
                "http://127.0.0.1:3000",
            ]
            if origin
        ]
    )
)

DEFAULT_SQLITE_URL = f"sqlite:///{(BASE_DIR / 'app.db').as_posix()}"
DATABASE_URL = os.getenv("DATABASE_URL", DEFAULT_SQLITE_URL).strip() or DEFAULT_SQLITE_URL
JWT_SECRET_KEY = os.getenv("JWT_SECRET_KEY", "change_me").strip() or "change_me"
REDIS_URL = os.getenv("REDIS_URL", "redis://localhost:6379/0").strip()
CHROMA_COLLECTION = os.getenv("CHROMA_COLLECTION", "rag_documents").strip()
MAX_UPLOAD_MB = int(os.getenv("MAX_UPLOAD_MB", "25"))
MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024

UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
CHROMA_DIR.mkdir(parents=True, exist_ok=True)

_PLACEHOLDER_KEYS = {"", "your_gemini_key_here", "your_gemini_api_key"}


def is_gemini_configured() -> bool:
    return bool(GEMINI_API_KEY) and GEMINI_API_KEY.lower() not in _PLACEHOLDER_KEYS


def require_gemini_key() -> str:
    if not is_gemini_configured():
        raise RuntimeError(
            "GEMINI_API_KEY is not configured. Add a valid key to backend/.env."
        )
    return GEMINI_API_KEY
