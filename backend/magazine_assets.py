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


def watermark_page(data: bytes, label: str, *, max_width: int | None = None, font_path: str | None = None) -> bytes:
    with Image.open(io.BytesIO(data)) as source:
        if source.width * source.height > 8_000_000:
            raise ValueError('Page exceeds pixel limit.')
        page = source.convert('RGB')
    if max_width and page.width > max_width:
        page.thumbnail((max_width, max(1, round(page.height * max_width / page.width))), Image.Resampling.LANCZOS)
    def font_at(size):
        try:
            return ImageFont.truetype(font_path or 'DejaVuSans.ttf', size)
        except OSError:
            if font_path:
                raise ValueError('Personalisation font unavailable')
            return ImageFont.load_default(size=size)

    clean = re.sub(r'[\x00-\x1f\x7f]', '', label)[:180]
    line = (clean if font_path else clean.encode('ascii', 'replace').decode('ascii')) or 'ParikshaGPT'
    padding = max(8, page.width // 70)
    available = max(1, page.width - 2 * padding)
    overlay = Image.new('RGBA', page.size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)
    latin_fonts = {}
    def runs(text, font):
        if not font_path:
            return [(text, font)]
        from pathlib import Path
        if font.size not in latin_fonts:
            latin_fonts[font.size] = ImageFont.truetype(str(Path(font_path).with_name('NotoSans-Regular.ttf')), font.size)
        return [(part, font if re.search(r'[\u0c00-\u0c7f]', part) else latin_fonts[font.size])
                for part in re.findall(r'[\u0c00-\u0c7f\u200c\u200d]+|[^\u0c00-\u0c7f\u200c\u200d]+', text)]
    def measure(text, font):
        return sum(draw.textlength(part, font=face) for part, face in runs(text, font))
    def paint(target, position, text, fill, font):
        x, y = position
        for part, face in runs(text, font):
            target.text((x, y), part, fill=fill, font=face, anchor='lt')
            x += draw.textlength(part, font=face)

    # Two faint baked-in marks discourage cropped sharing without a text grid
    # competing with the lesson. Keep the full identity in the footer below.
    body_line = ' | '.join(line.split(' | ')[:2])
    body_size = max(10, min(22, page.width // 64))
    font = font_at(body_size)
    while measure(body_line, font) > available and body_size > 10:
        body_size -= 1
        font = font_at(body_size)
    while len(body_line) > 1 and measure(body_line, font) > available:
        body_line = body_line[:-1]
    width = measure(body_line, font)
    for fraction in (0.32, 0.72):
        paint(draw, ((page.width - width) / 2, int(page.height * fraction)), body_line, (55, 65, 81, 22), font)
    page = Image.alpha_composite(page.convert('RGBA'), overlay).convert('RGB')

    # Append a separate footer; never paint over the original page's last lines.
    footer_font = font_at(max(10, min(16, page.width // 85)))
    lines, current = [], ''
    for character in line:
        if current and measure(current + character, footer_font) > available:
            lines.append(current.rstrip())
            current = ''
        current += character
    lines.append(current.rstrip())
    box = footer_font.getbbox('అగ' if font_path else 'Ag')
    line_height = box[3] - box[1] + 6
    result = Image.new('RGB', (page.width, page.height + padding * 2 + line_height * len(lines)), '#f8fafc')
    result.paste(page, (0, 0))
    footer = ImageDraw.Draw(result)
    footer.line((0, page.height, page.width, page.height), fill='#e2e8f0')
    for number, text in enumerate(lines):
        paint(footer, (padding, page.height + padding + number * line_height), text, '#64748b', footer_font)
    output = io.BytesIO()
    result.save(output, 'WEBP', quality=85)
    return output.getvalue()
