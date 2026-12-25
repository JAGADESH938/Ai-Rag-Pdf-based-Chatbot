from collections import Counter

from app.core import CHROMA_COLLECTION, CHROMA_DIR
from app.rag.embeddings import get_embedding_model


def _get_chroma_client():
    import chromadb

    return chromadb.PersistentClient(path=str(CHROMA_DIR))


def get_vector_store(embeddings=None):
    """Open the persistent Chroma collection (auto-persists on writes)."""
    from langchain_chroma import Chroma

    return Chroma(
        collection_name=CHROMA_COLLECTION,
        persist_directory=str(CHROMA_DIR),
        embedding_function=embeddings or get_embedding_model(),
    )


def create_vector_store(chunks, embeddings=None):
    """Add chunks to the persistent Chroma collection."""
    db = get_vector_store(embeddings=embeddings)
    db.add_documents(chunks)
    return db


def delete_document_chunks(filename: str) -> int:
    """Delete all chunks whose source metadata matches filename."""
    client = _get_chroma_client()
    try:
        collection = client.get_collection(name=CHROMA_COLLECTION)
    except Exception:
        return 0

    existing = collection.get(where={"source": filename})
    ids = existing.get("ids") or []
    if ids:
        collection.delete(ids=ids)
    return len(ids)


def list_indexed_documents() -> list[dict]:
    """List indexed PDF filenames and chunk counts without calling Gemini."""
    client = _get_chroma_client()
    try:
        collection = client.get_collection(name=CHROMA_COLLECTION)
    except Exception:
        return []

    results = collection.get(include=["metadatas"])
    metadatas = results.get("metadatas") or []
    counts: Counter[str] = Counter()
    for meta in metadatas:
        if meta and meta.get("source"):
            counts[str(meta["source"])] += 1

    return [
        {"filename": name, "chunks": count}
        for name, count in sorted(counts.items())
    ]


def total_indexed_chunks() -> int:
    client = _get_chroma_client()
    try:
        collection = client.get_collection(name=CHROMA_COLLECTION)
    except Exception:
        return 0
    return collection.count()


def clear_vector_store() -> None:
    client = _get_chroma_client()
    try:
        client.delete_collection(name=CHROMA_COLLECTION)
    except Exception:
        pass
