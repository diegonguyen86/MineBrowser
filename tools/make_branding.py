"""Vẽ lại toàn bộ ảnh branding của MineBrowser: logo "thuyền giấy trên sóng".

Bản gốc của logo: design/brand/logo.svg và logo-private.svg (xem design/brand/README.md).
Script này vẽ lại đúng hình đó bằng Pillow (không cần cairo) để xuất mọi kích thước.

Chạy: python -I tools/make_branding.py src/browser/branding/minebrowser
Mỗi file .png/.jpg/.bmp/.ico trong thư mục được vẽ lại đúng kích thước, định dạng cũ.
"""
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

INK = "#3E3560"       # Mực tím
CREAM = "#FFF7F0"     # Mây sớm
LILAC_TEXT = "#8E7FD0"
DAY = {"sky": "#C9B8F2", "water1": "#9FD3E6", "water2": "#86C3DA", "boat": "#FFFDF8", "shade": "#EDE6FB"}
NIGHT = {"sky": "#3E3560", "water1": "#5B5296", "water2": "#4A4282", "boat": "#F3EEFF", "shade": "#D9CFF5"}
BLUSH, STAR = "#F4A6B4", "#FFD88A"
FONT_BOLD = Path(r"C:\Windows\Fonts\segoeuib.ttf")
FONT_REG = Path(r"C:\Windows\Fonts\segoeui.ttf")


def cubic(p0, p1, p2, p3, n=24):
    return [tuple((1 - t) ** 3 * a + 3 * (1 - t) ** 2 * t * b + 3 * (1 - t) * t * t * c + t ** 3 * e
                  for a, b, c, e in zip(p0, p1, p2, p3)) for t in (i / n for i in range(n + 1))]


def quad(p0, p1, p2, n=16):
    return [tuple((1 - t) ** 2 * a + 2 * (1 - t) * t * b + t * t * c for a, b, c in zip(p0, p1, p2))
            for t in (i / n for i in range(n + 1))]


def wave(segments, k):
    """segments: danh sách (p0, c1, c2, p3) theo toạ độ 1024; trả về đa giác đóng xuống đáy."""
    pts = []
    for seg in segments:
        pts += cubic(*seg)
    pts += [(1024, 1024), (0, 1024)]
    return [(x * k, y * k) for x, y in pts]


def logo(px, pal=None):
    """Logo vuông 1024: trời, sao, sóng, thuyền giấy có mặt cười. Vẽ ở 2048 rồi thu nhỏ cho mịn."""
    pal = pal or DAY
    k = 2
    s = 1024 * k
    scene = Image.new("RGBA", (s, s), pal["sky"])
    d = ImageDraw.Draw(scene)
    for cx, cy, r in ((300, 230, 16), (200, 380, 10)):
        d.ellipse([(cx - r) * k, (cy - r) * k, (cx + r) * k, (cy + r) * k], fill=CREAM)
    star = (quad((770, 180), (782, 238), (842, 250)) + quad((842, 250), (782, 262), (770, 320))
            + quad((770, 320), (758, 262), (698, 250)) + quad((698, 250), (758, 238), (770, 180)))
    d.polygon([(x * k, y * k) for x, y in star], fill=STAR)
    d.polygon(wave([((0, 705), (140, 665), (260, 745), (400, 705)),
                    ((400, 705), (540, 665), (660, 665), (800, 705)),
                    ((800, 705), (940, 745), (980, 745), (1024, 705))], k), fill=pal["water1"])
    d.polygon(wave([((0, 800), (160, 770), (300, 830), (460, 800)),
                    ((460, 800), (620, 770), (760, 770), (1024, 810))], k), fill=pal["water2"])

    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    mask = Image.new("L", (s, s), 0)
    ImageDraw.Draw(mask).rounded_rectangle([32 * k, 32 * k, 992 * k, 992 * k], radius=236 * k, fill=255)
    img.paste(scene, (0, 0), mask)

    d = ImageDraw.Draw(img)
    stroke = 30 * k
    # Hai cánh bên (phía sau) màu bóng, rồi thân và buồm màu giấy đè lên.
    for poly, color in (([(250, 560), (312, 470), (372, 560)], pal["shade"]),
                        ([(774, 560), (712, 470), (652, 560)], pal["shade"]),
                        ([(250, 560), (774, 560), (690, 690), (334, 690)], pal["boat"]),
                        ([(512, 270), (392, 560), (632, 560)], pal["boat"])):
        pts = [(x * k, y * k) for x, y in poly]
        d.polygon(pts, fill=color)
        d.line(pts + [pts[0]], fill=color, width=stroke, joint="curve")
        for x, y in pts:   # bo tròn góc như stroke-linejoin="round"
            d.ellipse([x - stroke / 2, y - stroke / 2, x + stroke / 2, y + stroke / 2], fill=color)
    d.polygon([(512 * k, 290 * k), (512 * k, 548 * k), (622 * k, 548 * k)], fill=pal["shade"])
    for cx in (418, 606):
        d.ellipse([(cx - 24) * k, 627 * k, (cx + 24) * k, 653 * k], fill=BLUSH)
    for cx in (458, 566):
        d.ellipse([(cx - 15) * k, 597 * k, (cx + 15) * k, 627 * k], fill=INK)
    smile = [(x * k, y * k) for x, y in quad((490, 640), (512, 662), (534, 640))]
    d.line(smile, fill=INK, width=12 * k, joint="curve")
    for x, y in (smile[0], smile[-1]):
        d.ellipse([x - 6 * k, y - 6 * k, x + 6 * k, y + 6 * k], fill=INK)
    return img.resize((px, px), Image.LANCZOS)


def font(path, size):
    return ImageFont.truetype(str(path), size) if path.exists() else ImageFont.load_default()


def banner(size, pal=None, text=True, mode="RGB"):
    """Ảnh chữ nhật (installer, about): nền Mây sớm, logo giữa, chữ "mine" đậm + "browser" nhạt."""
    pal = pal or DAY
    w, h = size
    night = pal is NIGHT
    img = Image.new("RGBA", size, INK if night else CREAM)
    show_text = text and h > 120
    side = int(min(w, h) * (0.45 if show_text else 0.7))
    lg = logo(side, pal)
    y = (h - side) // 2 - (int(h * 0.08) if show_text else 0)
    img.paste(lg, ((w - side) // 2, y), lg)
    if show_text:
        d = ImageDraw.Draw(img)
        fs = max(10, int(min(h * 0.09, w * 0.13)))
        b, r = font(FONT_BOLD, fs), font(FONT_REG, fs)
        w1, w2 = d.textlength("mine", font=b), d.textlength("browser", font=r)
        x = (w - w1 - w2) / 2
        ty = y + side + int(h * 0.03)
        d.text((x, ty), "mine", font=b, fill=CREAM if night else INK)
        d.text((x + w1, ty), "browser", font=r, fill=LILAC_TEXT)
    return img.convert(mode)


def document(px):
    img = Image.new("RGBA", (px, px), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    m = px * 0.12
    d.rounded_rectangle([m, px * 0.04, px - m, px * 0.96], radius=max(1, px * 0.06),
                        fill=(255, 253, 248, 255), outline=(201, 184, 242, 255), width=max(1, px // 32))
    small = logo(int(px * 0.5))
    img.paste(small, ((px - small.width) // 2, int(px * 0.3)), small)
    return img


def render(path: Path):
    name = path.name.lower()
    old = Image.open(path)
    size = old.size
    private = "private" in name or name.startswith("pbmode")
    pal = NIGHT if private else DAY
    square = size[0] == size[1]

    if path.suffix.lower() == ".ico":
        sizes = sorted(old.info.get("sizes", [size]))
        big = (document if name.startswith("document") else lambda p: logo(p, pal))(256)
        big.save(path, format="ICO", sizes=sizes)
        return f"ico {sizes}"
    if name.startswith("document"):
        img = document(size[0])
    elif square and path.suffix.lower() == ".png":
        img = logo(size[0], pal)
    else:
        img = banner(size, pal, mode=old.mode if old.mode in ("RGB", "RGBA") else "RGB")
    if path.suffix.lower() in (".jpg", ".bmp"):
        img = img.convert("RGB")
    img.save(path)
    return f"{size}"


SVG_WORDMARK = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 80">
  <text x="0" y="60" font-family="Quicksand, Segoe UI, sans-serif" font-size="64" fill="context-fill #3E3560"><tspan font-weight="700">mine</tspan><tspan font-weight="500" fill-opacity="0.6">browser</tspan></text>
</svg>
"""


def main(root: Path):
    for p in sorted(root.rglob("*")):
        if p.suffix.lower() in (".png", ".jpg", ".bmp", ".ico"):
            print(f"{p.relative_to(root)}: {render(p)}")
    brand = Path(__file__).resolve().parent.parent / "design" / "brand"
    (root / "content" / "about-logo.svg").write_text((brand / "logo.svg").read_text(encoding="utf-8"),
                                                     encoding="utf-8")
    for n in ("about-wordmark.svg", "firefox-wordmark.svg"):
        (root / "content" / n).write_text(SVG_WORDMARK, encoding="utf-8")
    print("svg: about-logo.svg, about-wordmark.svg, firefox-wordmark.svg")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
