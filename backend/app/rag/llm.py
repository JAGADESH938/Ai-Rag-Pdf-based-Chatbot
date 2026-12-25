from typing import Any

from langchain_google_genai import ChatGoogleGenerativeAI

from app.core import GEMINI_CHAT_MODEL, require_gemini_key


def extract_text_content(content: Any) -> str:
    """Normalize LangChain message content (str or list of content blocks) to str."""
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        parts: list[str] = []
        for item in content:
            if isinstance(item, str):
                parts.append(item)
            elif isinstance(item, dict) and item.get("text"):
                parts.append(str(item["text"]))
        return "".join(parts)
    return str(content or "")


def get_llm() -> ChatGoogleGenerativeAI:
    api_key = require_gemini_key()
    return ChatGoogleGenerativeAI(
        model=GEMINI_CHAT_MODEL,
        temperature=0,
        google_api_key=api_key,
    )


def build_rag_prompt(query: str, context: str, history: list[dict] | None = None) -> str:
    history_block = ""
    if history:
        recent = history[-6:]
        lines = []
        for msg in recent:
            role = "User" if msg.get("role") == "user" else "Assistant"
            text = str(msg.get("content", "")).strip()
            if text:
                lines.append(f"{role}: {text}")
        if lines:
            history_block = "\nConversation history:\n" + "\n".join(lines) + "\n"

    return (
        "You are a helpful document assistant. Answer the question using ONLY the "
        "provided context below. If the answer is not present in the context, say "
        "that you do not know based on the uploaded documents. Keep answers clear "
        "and concise, and use Markdown formatting when helpful.\n"
        f"{history_block}\n"
        f"Context:\n{context}\n\n"
        f"Question:\n{query}"
    )


async def stream_answer(query: str, context: str, history: list[dict] | None = None):
    llm = get_llm()
    prompt = build_rag_prompt(query, context, history=history)

    async for chunk in llm.astream(prompt):
        text = extract_text_content(chunk.content)
        if text:
            yield text
