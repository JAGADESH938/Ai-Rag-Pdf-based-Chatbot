from pathlib import Path

from app.rag.chunking import chunk_documents
from app.rag.embeddings import get_embedding_model
from app.rag.pdf_loader import load_pdf
from app.rag.vector_store import create_vector_store, delete_document_chunks


def process_pdf(file_path: str | Path) -> dict:
    path = Path(file_path)
    docs = load_pdf(path)
    if not docs:
        raise ValueError(
            "No extractable text found in this PDF. It may be scanned or image-only. "
            "Install Tesseract OCR and backend/requirements-ocr.txt for scanned PDFs."
        )

    chunks = chunk_documents(docs)
    if not chunks:
        raise ValueError("PDF text could not be split into searchable chunks.")

    embeddings = get_embedding_model()

    # Replace previous chunks for the same filename instead of duplicating them.
    delete_document_chunks(path.name)
    create_vector_store(chunks, embeddings=embeddings)

    return {
        "filename": path.name,
        "documents": len(docs),
        "chunks": len(chunks),
    }
