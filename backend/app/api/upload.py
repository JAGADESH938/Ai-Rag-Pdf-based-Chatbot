from pathlib import Path
import shutil

from fastapi import APIRouter, File, HTTPException, UploadFile, status

from app.core import MAX_UPLOAD_BYTES, MAX_UPLOAD_MB, UPLOAD_DIR
from app.rag.vector_store import (
    clear_vector_store,
    delete_document_chunks,
    list_indexed_documents,
)
from app.services.process_pdf import process_pdf

router = APIRouter(tags=["Upload"])

PDF_MAGIC_BYTES = b"%PDF-"


@router.post("/upload")
async def upload_pdf(file: UploadFile = File(...)):
    filename = Path(file.filename or "").name

    if not filename or not filename.lower().endswith(".pdf"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only PDF files are allowed.",
        )

    header = await file.read(len(PDF_MAGIC_BYTES))
    if header != PDF_MAGIC_BYTES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="The uploaded file does not appear to be a valid PDF.",
        )
    await file.seek(0)

    file_path = UPLOAD_DIR / filename
    total_bytes = 0

    try:
        with file_path.open("wb") as buffer:
            while chunk := await file.read(1024 * 1024):
                total_bytes += len(chunk)
                if total_bytes > MAX_UPLOAD_BYTES:
                    raise HTTPException(
                        status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                        detail=f"File exceeds maximum allowed size of {MAX_UPLOAD_MB} MB.",
                    )
                buffer.write(chunk)

        result = process_pdf(file_path)
    except HTTPException:
        file_path.unlink(missing_ok=True)
        raise
    except ValueError as exc:
        file_path.unlink(missing_ok=True)
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(exc),
        ) from exc
    except RuntimeError as exc:
        file_path.unlink(missing_ok=True)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc
    except Exception as exc:
        file_path.unlink(missing_ok=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"PDF processing failed: {exc}",
        ) from exc

    return {
        "message": "PDF uploaded and processed successfully",
        "filename": result["filename"],
        "pages": result["documents"],
        "chunks": result["chunks"],
    }


@router.get("/documents")
def get_documents():
    return {"documents": list_indexed_documents()}


@router.delete("/documents/{filename}")
def delete_document(filename: str):
    safe_name = Path(filename).name
    if not safe_name:
        raise HTTPException(status_code=400, detail="Invalid filename.")

    removed_chunks = delete_document_chunks(safe_name)
    file_path = UPLOAD_DIR / safe_name
    file_existed = file_path.exists()
    file_path.unlink(missing_ok=True)

    if removed_chunks == 0 and not file_existed:
        raise HTTPException(status_code=404, detail="Document not found.")

    return {
        "message": f"Deleted {safe_name}.",
        "filename": safe_name,
        "removed_chunks": removed_chunks,
    }


@router.delete("/documents")
def clear_all_documents():
    clear_vector_store()
    for item in UPLOAD_DIR.iterdir():
        if item.name == ".gitkeep":
            continue
        if item.is_file():
            item.unlink(missing_ok=True)
        elif item.is_dir():
            shutil.rmtree(item, ignore_errors=True)

    return {"message": "All indexed documents cleared."}
