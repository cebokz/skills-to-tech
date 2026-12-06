"""
Cut the Skills to Tech logo into the pieces the app uses.

    python tools/make_brand_assets.py "C:/Users/cebok/Downloads/Skills to Tech Brand Logo.png"

Outputs (assets/brand/ unless noted), all with transparent backgrounds:
    chevron-top.png / chevron-bottom.png   the two arrow halves (intro animation)
    chevron.png                            the whole arrow
    wordmark-dark.png                      "Skills to Tech" as in the logo (black + blue)
    wordmark-light.png                     same, black turned white (for dark backgrounds)
    logo.png                               full logo
    ../icon.png, ../android-icon-*.png, ../favicon.png   app icons from the arrow

The logo sits on white, so each pixel's transparency is worked out from how far
it is from white, and its true colour is recovered ("un-mixing" from white).
"""
import sys
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "assets" / "brand"
OUT.mkdir(parents=True, exist_ok=True)


def to_transparent(img):
    """White background -> transparent, keeping anti-aliased edges smooth."""
    img = img.convert("RGB")
    out = Image.new("RGBA", img.size)
    src, dst = img.load(), out.load()
    for y in range(img.height):
        for x in range(img.width):
            r, g, b = src[x, y]
            a = 1 - min(r, g, b) / 255
            if a < 0.04:
                dst[x, y] = (0, 0, 0, 0)
                continue
            un = lambda c: max(0, min(255, round((c - (1 - a) * 255) / a)))
            dst[x, y] = (un(r), un(g), un(b), round(a * 255))
    return out


def blank_runs(flags):
    """Return (start, end) runs of True values."""
    runs, start = [], None
    for i, f in enumerate(flags + [False]):
        if f and start is None:
            start = i
        if not f and start is not None:
            runs.append((start, i))
            start = None
    return runs


def main(path):
    base = Image.new("RGB", Image.open(path).size, "white")
    src = Image.open(path).convert("RGBA")
    base.paste(src, mask=src.split()[3])
    logo = to_transparent(base)
    logo = logo.crop(logo.getbbox())
    logo.save(OUT / "logo.png")

    # Columns with any ink -> first ink run is the arrow, the rest is the text.
    a = logo.split()[3].load()
    col_ink = [any(a[x, y] > 20 for y in range(logo.height)) for x in range(logo.width)]
    runs = blank_runs(col_ink)
    chev_end = runs[0][1]
    chevron = logo.crop((0, 0, chev_end, logo.height))
    chevron = chevron.crop(chevron.getbbox())
    words = logo.crop((runs[1][0], 0, logo.width, logo.height))
    words = words.crop(words.getbbox())
    chevron.save(OUT / "chevron.png")
    words.save(OUT / "wordmark-dark.png")

    # Split the arrow into its two halves at the thin gap between them.
    # Both halves keep the full arrow's size so they line up when stacked.
    ca = chevron.split()[3].load()
    mid = chevron.height // 2
    gap = min(range(mid - 40, mid + 40), key=lambda y: sum(ca[x, y] for x in range(chevron.width)))
    top = Image.new("RGBA", chevron.size)
    top.paste(chevron.crop((0, 0, chevron.width, gap)), (0, 0))
    bottom = Image.new("RGBA", chevron.size)
    bottom.paste(chevron.crop((0, gap, chevron.width, chevron.height)), (0, gap))
    top.save(OUT / "chevron-top.png")
    bottom.save(OUT / "chevron-bottom.png")

    # Light wordmark: neutral (black/grey) ink -> white, blue stays blue.
    light = words.copy()
    px = light.load()
    for y in range(light.height):
        for x in range(light.width):
            r, g, b, al = px[x, y]
            if al and max(r, g, b) - min(r, g, b) < 40:
                px[x, y] = (255, 255, 255, al)
    light.save(OUT / "wordmark-light.png")

    # App icons from the arrow.
    def square(size, scale, bg):
        canvas = Image.new("RGBA", (size, size), bg)
        # fit the arrow inside size*scale (enlarging if needed)
        f = size * scale / max(chevron.size)
        c = chevron.resize((max(1, round(chevron.width * f)), max(1, round(chevron.height * f))), Image.LANCZOS)
        # nudge right a little: the arrow's visual centre is left of its box
        canvas.alpha_composite(c, ((size - c.width) // 2 + int(size * 0.03), (size - c.height) // 2))
        return canvas

    assets = ROOT / "assets"
    square(1024, 0.56, "white").convert("RGB").save(assets / "icon.png")
    square(1024, 0.42, (0, 0, 0, 0)).save(assets / "android-icon-foreground.png")
    Image.new("RGB", (1024, 1024), "white").save(assets / "android-icon-background.png")
    mono = square(1024, 0.42, (0, 0, 0, 0))
    mono.putdata([(255, 255, 255, p[3]) for p in mono.getdata()])
    mono.save(assets / "android-icon-monochrome.png")
    square(48, 0.7, "white").save(assets / "favicon.png")

    print("chevron", chevron.size, "split at", gap, "| wordmark", words.size)


if __name__ == "__main__":
    main(sys.argv[1])
