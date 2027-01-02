# SPDX-License-Identifier: GPL-3.0-only
# Generates Android adaptive foreground, legacy square, and legacy round
# launcher icons from mobile/assets/icon-source.jpg.

import os
from PIL import Image, ImageDraw

MOBILE_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
SRC_PATH = os.path.join(MOBILE_DIR, "assets", "icon-source.jpg")
RES_DIR = os.path.join(MOBILE_DIR, "android", "app", "src", "main", "res")

ADAPTIVE_SIZES = {
    "mipmap-mdpi": 108,
    "mipmap-hdpi": 162,
    "mipmap-xhdpi": 216,
    "mipmap-xxhdpi": 324,
    "mipmap-xxxhdpi": 432,
}

LEGACY_SIZES = {
    "mipmap-mdpi": 48,
    "mipmap-hdpi": 72,
    "mipmap-xhdpi": 96,
    "mipmap-xxhdpi": 144,
    "mipmap-xxxhdpi": 192,
}


def load_trimmed_artwork(path):
    img = Image.open(path).convert("RGB")
    # Find bounding box of pixels brighter than dark background noise (glow preserved).
    pixels = img.load()
    w, h = img.size
    min_x, min_y, max_x, max_y = w, h, 0, 0
    for y in range(h):
        for x in range(w):
            r, g, b = pixels[x, y]
            if r > 18 or g > 18 or b > 18:
                if x < min_x:
                    min_x = x
                if y < min_y:
                    min_y = y
                if x > max_x:
                    max_x = x
                if y > max_y:
                    max_y = y
    if max_x <= min_x or max_y <= min_y:
        return img
    pad = max(8, int(min(w, h) * 0.02))
    box = (
        max(0, min_x - pad),
        max(0, min_y - pad),
        min(w, max_x + pad),
        min(h, max_y + pad),
    )
    return img.crop(box)


def place_centered(artwork, canvas_size, scale, mode="RGBA", bg=(0, 0, 0, 255)):
    canvas = Image.new(mode, (canvas_size, canvas_size), bg)
    target = int(round(canvas_size * scale))
    aw, ah = artwork.size
    ratio = min(target / aw, target / ah)
    nw = max(1, int(round(aw * ratio)))
    nh = max(1, int(round(ah * ratio)))
    resized = artwork.resize((nw, nh), Image.Resampling.LANCZOS).convert(mode)
    ox = (canvas_size - nw) // 2
    oy = (canvas_size - nh) // 2
    canvas.paste(resized, (ox, oy))
    return canvas


def main():
    assert os.path.exists(SRC_PATH), f"Missing icon source: {SRC_PATH}"
    artwork = load_trimmed_artwork(SRC_PATH)

    # Adaptive foreground: 58% keeps the glowing COMP/UTE text comfortably inside the 66.7% safe zone.
    for folder, size in ADAPTIVE_SIZES.items():
        out_dir = os.path.join(RES_DIR, folder)
        os.makedirs(out_dir, exist_ok=True)
        fg = place_centered(artwork, size, scale=0.58, mode="RGBA", bg=(0, 0, 0, 255))
        fg.save(os.path.join(out_dir, "ic_launcher_foreground.png"), "PNG", optimize=True)

    # Legacy square & round launcher icons.
    for folder, size in LEGACY_SIZES.items():
        out_dir = os.path.join(RES_DIR, folder)
        os.makedirs(out_dir, exist_ok=True)

        sq = place_centered(artwork, size, scale=0.76, mode="RGBA", bg=(0, 0, 0, 255))
        sq.save(os.path.join(out_dir, "ic_launcher.png"), "PNG", optimize=True)

        rnd_base = place_centered(artwork, size, scale=0.72, mode="RGBA", bg=(0, 0, 0, 255))
        # Render supersampled circle mask for smooth anti-aliased edge.
        mask_hi = Image.new("L", (size * 4, size * 4), 0)
        ImageDraw.Draw(mask_hi).ellipse((0, 0, size * 4 - 1, size * 4 - 1), fill=255)
        mask = mask_hi.resize((size, size), Image.Resampling.LANCZOS)
        rnd_base.putalpha(mask)
        rnd_base.save(os.path.join(out_dir, "ic_launcher_round.png"), "PNG", optimize=True)

    print("OK: Generated adaptive foreground, legacy square, and legacy round icons.")


if __name__ == "__main__":
    main()
