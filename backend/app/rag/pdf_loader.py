from pathlib import Path

from langchain_core.documents import Document
from pypdf import PdfReader


def load_pdf(path: str | Path) -> list[Document]:
    file_path = Path(path)
    reader = PdfReader(str(file_path))

    docs: list[Document] = []
    for page_index, page in enumerate(reader.pages):
        text = page.extract_text() or ""
        if text.strip():
            docs.append(
                Document(
                    page_content=text,
                    metadata={"source": file_path.name, "page": page_index},
                )
            )
    return docs
