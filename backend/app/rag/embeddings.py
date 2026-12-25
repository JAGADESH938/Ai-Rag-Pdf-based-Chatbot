from langchain_google_genai import GoogleGenerativeAIEmbeddings

from app.core import GEMINI_EMBEDDING_MODEL, require_gemini_key


def get_embedding_model() -> GoogleGenerativeAIEmbeddings:
    api_key = require_gemini_key()
    return GoogleGenerativeAIEmbeddings(
        model=GEMINI_EMBEDDING_MODEL,
        google_api_key=api_key,
    )
