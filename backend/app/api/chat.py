import json
from pathlib import Path
from typing import Literal

from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel, Field
from sse_starlette.sse import EventSourceResponse

from app.rag.llm import build_rag_prompt, extract_text_content, get_llm, stream_answer
from app.rag.vector_store import get_vector_store

router = APIRouter(tags=["Chat"])


class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str


class ChatRequest(BaseModel):
    query: str
    filename: str | None = None
    history: list[ChatMessage] = Field(default_factory=list)


def retrieve_context(query: str, filename: str | None = None, k: int = 5):
    db = get_vector_store()
    search_kwargs: dict = {"k": k}
    if filename:
        search_kwargs["filter"] = {"source": Path(filename).name}

    retriever = db.as_retriever(search_kwargs=search_kwargs)
    docs = retriever.invoke(query)
    context = "\n\n".join(doc.page_content for doc in docs if doc.page_content)
    sources = [
        {
            "source": Path(str(doc.metadata.get("source", "uploaded PDF"))).name,
            "page": doc.metadata.get("page"),
            "preview": doc.page_content[:300],
        }
        for doc in docs
    ]
    return context, sources


@router.post("/chat")
async def chat(req: ChatRequest):
    query = req.query.strip()
    if not query:
        raise HTTPException(status_code=400, detail="Query is required.")

    try:
        context, sources = retrieve_context(query, filename=req.filename)
    except RuntimeError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc

    if not context:
        return {
            "answer": "I could not find any indexed PDF content yet. Upload and process a PDF first.",
            "sources": [],
        }

    try:
        llm = get_llm()
        history = [msg.model_dump() for msg in req.history]
        prompt = build_rag_prompt(query, context, history=history)
        response = llm.invoke(prompt)
    except RuntimeError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to generate answer: {exc}",
        ) from exc

    return {
        "answer": extract_text_content(response.content),
        "sources": sources,
    }


@router.get("/chat/stream")
async def chat_stream(query: str, filename: str | None = None):
    cleaned_query = query.strip()
    if not cleaned_query:
        raise HTTPException(status_code=400, detail="Query is required.")

    async def event_generator():
        try:
            context, sources = retrieve_context(cleaned_query, filename=filename)
        except Exception as exc:
            yield {"event": "error", "data": json.dumps({"detail": str(exc)})}
            return

        if not context:
            yield {
                "event": "token",
                "data": json.dumps({"token": "Upload and process a PDF first."}),
            }
            yield {"event": "done", "data": "[]"}
            return

        try:
            async for token in stream_answer(cleaned_query, context):
                yield {"event": "token", "data": json.dumps({"token": token})}
            yield {"event": "done", "data": json.dumps(sources)}
        except Exception as exc:
            yield {"event": "error", "data": json.dumps({"detail": str(exc)})}

    return EventSourceResponse(event_generator())
