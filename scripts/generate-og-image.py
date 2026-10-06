import os
from PIL import Image, ImageDraw, ImageFont, ImageFilter

def generate_og_image():
    w, h = 1200, 630
    base = Image.new('RGBA', (w, h), (9, 20, 36, 255))
    draw = ImageDraw.Draw(base)

    # Background gradient
    for y in range(h):
        for x in range(0, w, 4):
            t = (x / w * 0.5 + y / h * 0.5)
            r = int(9 * (1 - t) + 15 * t)
            g = int(20 * (1 - t) + 38 * t)
            b = int(36 * (1 - t) + 65 * t)
            draw.rectangle([x, y, x + 4, y + 1], fill=(r, g, b, 255))

    # Ambient glows
    glow = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    gdraw = ImageDraw.Draw(glow)
    gdraw.ellipse([800, -100, 1300, 400], fill=(15, 159, 140, 35))
    gdraw.ellipse([-100, 350, 400, 850], fill=(16, 185, 129, 25))
    gdraw.ellipse([500, 150, 1000, 650], fill=(37, 99, 235, 20))
    glow = glow.filter(ImageFilter.GaussianBlur(80))
    base = Image.alpha_composite(base, glow)
    draw = ImageDraw.Draw(base)

    # Border frame
    draw.rounded_rectangle([20, 20, w - 20, h - 20], radius=24, outline=(30, 58, 92, 180), width=2)

    # Logo mark
    icon_path = os.path.join(os.path.dirname(__file__), '..', 'public', 'pwa-192x192.png')
    if os.path.exists(icon_path):
        icon = Image.open(icon_path).convert('RGBA').resize((100, 100), Image.Resampling.LANCZOS)
        base.paste(icon, (80, 80), icon)

    def get_font(size, bold=True):
        candidates = [
            '/System/Library/Fonts/Supplemental/Arial Bold.ttf' if bold else '/System/Library/Fonts/Supplemental/Arial.ttf',
            '/System/Library/Fonts/Helvetica.ttc',
            '/Library/Fonts/Arial Bold.ttf',
        ]
        for p in candidates:
            if os.path.exists(p):
                try:
                    return ImageFont.truetype(p, size)
                except Exception:
                    pass
        return ImageFont.load_default()

    font_brand = get_font(52, True)
    font_title = get_font(42, True)
    font_sub = get_font(24, False)
    font_badge = get_font(18, True)
    font_stats = get_font(22, True)

    draw.text((200, 85), 'Pariksha', font=font_brand, fill=(255, 255, 255, 255))
    draw.text((415, 85), 'GPT', font=font_brand, fill=(16, 185, 129, 255))

    pill_x, pill_y = 80, 220
    draw.rounded_rectangle([pill_x, pill_y, pill_x + 395, pill_y + 36], radius=18, fill=(15, 159, 140, 45), outline=(15, 159, 140, 120), width=1)
    draw.text((pill_x + 18, pill_y + 8), 'AI-POWERED CIVIL SERVICES PYQ ENGINE', font=font_badge, fill=(141, 244, 207, 255))

    draw.text((80, 275), 'Practice UPSC & State PSC Previous Papers', font=font_title, fill=(255, 255, 255, 255))
    draw.text((80, 335), 'With Pedagogical AI Explanations & Pattern Intelligence', font=font_title, fill=(141, 244, 207, 255))

    draw.text((80, 410), 'Official Published Question Papers  ·  Timed Exam Mocks  ·  Examiner Trap Warnings', font=font_sub, fill=(148, 163, 184, 255))

    commissions = ['UPSC Prelims', 'APPSC Group 1 & 2', 'TSPSC Group 1 & 2', 'Police SI (AP & TS)', 'Free Study Notes']
    curr_x = 80
    badge_y = 480
    for comm in commissions:
        bbox = font_badge.getbbox(comm)
        bw = bbox[2] - bbox[0] + 32
        draw.rounded_rectangle([curr_x, badge_y, curr_x + bw, badge_y + 44], radius=12, fill=(19, 41, 68, 220), outline=(51, 92, 140, 200), width=1)
        draw.text((curr_x + 16, badge_y + 12), comm, font=font_badge, fill=(226, 232, 240, 255))
        curr_x += bw + 14

    draw.text((80, 560), 'parikshagpt.in', font=font_stats, fill=(16, 185, 129, 255))
    draw.text((250, 562), '— Free Trial  ·  No Card Required', font=font_sub, fill=(100, 116, 139, 255))

    out_path = os.path.join(os.path.dirname(__file__), '..', 'public', 'og-image-1200x630.png')
    base.convert('RGB').save(out_path, 'PNG', quality=95)
    print(f'Generated {out_path} ({w}x{h})')

if __name__ == '__main__':
    generate_og_image()
