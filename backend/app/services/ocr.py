def image_to_text(image_path: str) -> str:
    """Extract text from an image using Tesseract OCR (optional dependency)."""
    try:
        from PIL import Image
        import pytesseract
    except ImportError as exc:
        raise RuntimeError(
            "OCR dependencies are not installed. Install backend/requirements-ocr.txt "
            "and Tesseract OCR on your system."
        ) from exc

    return pytesseract.image_to_string(Image.open(image_path))
