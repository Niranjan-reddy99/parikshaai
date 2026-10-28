"""Bounded prepared-page import and baked-in watermarks. Never accepts a PDF."""
import io
import json
import re
import warnings
import zipfile

from PIL import Image, ImageDraw, ImageFont
from pydantic import BaseModel, Field

MAX_PACKAGE_BYTES = 75 * 1024 * 1024
MAX_UNPACKED_BYTES = 150 * 1024 * 1024
BUCKET = 'magazine-pages'


class MagazineManifest(BaseModel):
    slug: str = Field(pattern=r'^[a-z0-9][a-z0-9-]{2,79}$')
    title: str = Field(min_length=1, max_length=180)
    description: str = Field(default='', max_length=1500)
    issue_month: str = Field(pattern=r'^\d{4}-\d{2}-01$')
    page_count: int = Field(ge=1, le=200)
    sample_pages: int = Field(ge=1, le=5)


def read_package(data: bytes):
    if len(data) > MAX_PACKAGE_BYTES:
        raise ValueError('Package exceeds 75 MB.')
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        infos = archive.infolist()
        if len(infos) > 401 or sum(i.file_size for i in infos) > MAX_UNPACKED_BYTES:
            raise ValueError('Package has too many files or exceeds the unpacked size limit.')
        names = [i.filename for i in infos]
        if len(set(names)) != len(names) or 'manifest.json' not in names:
            raise ValueError('Package must contain one manifest and no duplicate files.')
        if archive.getinfo('manifest.json').file_size > 4096:
            raise ValueError('Manifest is too large.')
        manifest = MagazineManifest.model_validate(json.loads(archive.read('manifest.json')))
        # Parse an actual date, not just the shape of a date.
        from datetime import date
        date.fromisoformat(manifest.issue_month)
        if manifest.sample_pages > manifest.page_count:
            raise ValueError('Sample exceeds page count.')
        expected = {'manifest.json'} | {f'{n:03}.{ext}' for n in range(1, manifest.page_count+1) for ext in ('webp', 'txt')}
        if set(names) != expected:
            raise ValueError('Only numbered WebP pages and text alternatives are accepted. No PDF or extra files.')
        pages = []
        for number in range(1, manifest.page_count+1):
            image_info = archive.getinfo(f'{number:03}.webp')
            text_info = archive.getinfo(f'{number:03}.txt')
            if image_info.file_size > 5*1024*1024 or text_info.file_size > 100_000:
                raise ValueError('Page or text alternative is too large.')
            raw = archive.read(image_info)
            with warnings.catch_warnings():
                warnings.simplefilter('error', Image.DecompressionBombWarning)
                with Image.open(io.BytesIO(raw)) as image:
                    if image.format != 'WEBP' or image.width * image.height > 8_000_000 or getattr(image, 'n_frames', 1) != 1:
                        raise ValueError('Each page must be a still WebP image of at most 8 megapixels.')
                    image.load()
            text = archive.read(text_info).decode('utf-8')
            if not text.strip():
                raise ValueError('Every page needs a non-empty text alternative. Add OCR for scanned pages.')
            pages.append((number, raw, text))
        return manifest, pages


def masked_email(value: str) -> str:
    local, _, domain = value.partition('@')
    return f'{local[:1]}***@{domain}' if domain else ''


def watermark_page(data: bytes, label: str) -> bytes:
    with Image.open(io.BytesIO(data)) as source:
        if source.width * source.height > 8_000_000:
            raise ValueError('Page exceeds pixel limit.')
        page = source.convert('RGB')
    size = max(16, page.width // 50)
    try:
        font = ImageFont.truetype('DejaVuSans.ttf', size)
    except OSError:
        font = ImageFont.load_default(size=size)
    # Repeat across content; this is part of the delivered pixels, not a DOM overlay.
    clean = re.sub(r'[\x00-\x1f\x7f]', '', label)[:180]
    overlay = Image.new('RGBA', page.size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)
    line = clean.encode('ascii', 'replace').decode('ascii')
    width = max(1, int(draw.textlength(line, font=font)))
    for y in range(size * 2, page.height, size * 7):
        for x in range(-width//3, page.width, width + size*3):
            draw.text((x, y), line, fill=(30, 70, 85, 70), font=font)
    footer = ImageDraw.Draw(page)
    footer.rectangle((0, page.height-size*2, page.width, page.height), fill='white')
    footer.text((size//2, page.height-size*2), line, fill='#174653', font=font)
    page = Image.alpha_composite(page.convert('RGBA'), overlay).convert('RGB')
    output = io.BytesIO()
    page.save(output, 'WEBP', quality=85)
    return output.getvalue()
