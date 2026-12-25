from app.core import REDIS_URL


def create_celery_app():
    """Create the optional Celery app (requires backend/requirements-workers.txt)."""
    from celery import Celery

    return Celery(
        "ai_rag_chatbot",
        broker=REDIS_URL,
        backend=REDIS_URL,
    )
