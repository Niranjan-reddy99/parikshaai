"""Generate a flattened personalised PDF once; reuse its private stored copy."""
import io
from pathlib import Path

import fitz
from PIL import Image

from magazine_assets import watermark_page

DOWNLOAD_BUCKET = 'magazine-downloads'
MAX_DOWNLOAD_BYTES = 45 * 1024 * 1024
FONT = Path(__file__).resolve().parent / 'assets/fonts/NotoSansTelugu-Regular.ttf'


def prepare_personalised_pdf(pages, label, output: Path):
    """Consume source pages incrementally; no editable watermark objects/text layer."""
    with fitz.open() as document:
        for raw in pages:
            marked = watermark_page(raw, label, font_path=str(FONT))
            with Image.open(io.BytesIO(marked)) as image:
                # PDF readers universally support JPEG; embed already marked pixels.
                encoded = io.BytesIO()
                image.convert('RGB').save(encoded, 'JPEG', quality=88, optimize=True)
                width, height = image.size
            page = document.new_page(width=595, height=595 * height / width)
            page.insert_image(page.rect, stream=encoded.getvalue())
        if not 1 <= len(document) <= 200:
            raise ValueError('Invalid booklet page count')
        document.set_metadata({'title': 'ParikshaGPT personalised study booklet', 'producer': 'ParikshaGPT'})
        document.save(output, garbage=4, deflate=True)
    if output.stat().st_size > MAX_DOWNLOAD_BYTES:
        raise ValueError('Personalised PDF exceeds 45 MB; optimise the booklet before sale')
