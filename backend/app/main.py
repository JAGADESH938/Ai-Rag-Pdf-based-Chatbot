from contextlib import asynccontextmanager
import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core import (
    ALLOWED_ORIGINS,
    DATABASE_URL,
    GEMINI_CHAT_MODEL,
    is_gemini_configured,
)
from app.api.chat import router as chat_router
from app.api.summarize import router as summarize_router
from app.api.upload import router as upload_router
from app.auth.routes import router as auth_router
from app.database.session import init_db
from app.rag.vector_store import total_indexed_chunks

logger = logging.getLogger("uvicorn.error")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    if not is_gemini_configured():
        logger.warning(
            "GEMINI_API_KEY is missing or still a placeholder. "
            "Set a valid key in backend/.env before uploading or chatting."
        )
    yield


app = FastAPI(title="AI RAG Chatbot Backend", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(upload_router)
app.include_router(chat_router)
app.include_router(summarize_router)
app.include_router(auth_router)


@app.get("/")
def home():
    return {
        "message": "AI RAG Backend Running",
        "gemini_configured": is_gemini_configured(),
        "docs": "/docs",
    }


@app.get("/health")
def health():
    db_type = "sqlite" if DATABASE_URL.startswith("sqlite") else "postgresql"
    vector_store_status = "ok"
    indexed_chunks = 0
    vector_store_error = None
    try:
        indexed_chunks = total_indexed_chunks()
    except Exception as exc:
        vector_store_status = "error"
        vector_store_error = str(exc)

    payload = {
        "status": "ok",
        "gemini_configured": is_gemini_configured(),
        "model": GEMINI_CHAT_MODEL,
        "indexed_chunks": indexed_chunks,
        "database": db_type,
        "vector_store": vector_store_status,
    }
    if vector_store_error:
        payload["vector_store_error"] = vector_store_error
    return payload
