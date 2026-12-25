from pathlib import Path

from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel

from app.rag.llm import extract_text_content, get_llm
from app.rag.vector_store import get_vector_store

router = APIRouter(tags=["Summaries"])


class SummaryRequest(BaseModel):
    topic: str = "Summarize the main points, findings, and conclusions of the uploaded PDF"
    filename: str | None = None


@router.post("/summarize")
async def summarize(req: SummaryRequest):
    try:
        db = get_vector_store()
        search_kwargs: dict = {"k": 8}
        if req.filename:
            search_kwargs["filter"] = {"source": Path(req.filename).name}

        docs = db.similarity_search(req.topic, **search_kwargs)
    except RuntimeError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc

    context = "\n\n".join(doc.page_content for doc in docs if doc.page_content)
    if not context:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No indexed PDF content found.",
        )

    sources = [
        {
            "source": Path(str(doc.metadata.get("source", "uploaded PDF"))).name,
            "page": doc.metadata.get("page"),
            "preview": doc.page_content[:300],
        }
        for doc in docs
    ]

    try:
        llm = get_llm()
        response = llm.invoke(
            f"""Create a clear, structured summary using ONLY the PDF context below.
Include key points and conclusions using concise Markdown bullet points.

Context:
{context}
"""
        )
    except RuntimeError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to generate summary: {exc}",
        ) from exc

    return {
        "summary": extract_text_content(response.content),
        "sources": sources,
    }
