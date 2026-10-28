"""Render locally, once. Upload the resulting ZIP, never the original PDF.

python scripts/prepare_magazine.py /private/booklet.pdf --slug october-2026 \
  --title 'October Current Affairs' --month 2026-10 --output /private/october.zip
"""
import argparse
import io
import json
import zipfile
from pathlib import Path

import fitz
from PIL import Image


def prepare(pdf: Path, output: Path, slug: str, title: str, month: str, sample_pages=3, description=''):
    import sys
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    from magazine_assets import MagazineManifest, read_package
    with fitz.open(pdf) as document:
        if not document.is_pdf or document.needs_pass or not 1 <= len(document) <= 200:
            raise ValueError('Use an unencrypted PDF with 1–200 pages.')
        manifest = MagazineManifest(slug=slug, title=title, issue_month=f'{month}-01',
                                    page_count=len(document), sample_pages=min(sample_pages, len(document)),
                                    description=description)
        # Build outside the repository/public directory. The original remains local.
        with zipfile.ZipFile(output, 'w', compression=zipfile.ZIP_STORED) as package:
            package.writestr('manifest.json', json.dumps(manifest.model_dump()))
            for index, page in enumerate(document, 1):
                scale = min(1400 / page.rect.width, 2000 / page.rect.height)
                pix = page.get_pixmap(matrix=fitz.Matrix(scale, scale), alpha=False)
                image = Image.frombytes('RGB', (pix.width, pix.height), pix.samples)
                encoded = io.BytesIO()
                image.save(encoded, 'WEBP', quality=85)
                package.writestr(f'{index:03}.webp', encoded.getvalue())
                text = page.get_text().strip()
                if not text:
                    raise ValueError(f'Page {index} needs an OCR text alternative before publication.')
                package.writestr(f'{index:03}.txt', text)
    read_package(output.read_bytes())
    output.chmod(0o600)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('pdf', type=Path)
    parser.add_argument('--output', required=True, type=Path)
    parser.add_argument('--slug', required=True)
    parser.add_argument('--title', required=True)
    parser.add_argument('--month', required=True)
    parser.add_argument('--sample-pages', type=int, default=3)
    parser.add_argument('--description', default='')
    args = parser.parse_args()
    if args.output.exists():
        parser.error('Output already exists; choose a new filename.')
    try:
        prepare(**vars(args))
    except Exception:
        args.output.unlink(missing_ok=True)
        raise
    print(f'Prepared {args.output}. Review every page, then import it in the private admin portal.')
