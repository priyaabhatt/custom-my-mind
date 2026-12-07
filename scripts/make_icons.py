"""Draws the extension icon: three stacked cards on an indigo tile."""
from PIL import Image, ImageDraw

def icon(size):
    s = 8  # supersample
    W = size * s
    img = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([0, 0, W - 1, W - 1], radius=int(W * 0.24), fill=(75, 75, 200, 255))
    cards = [
        (0.30, 0.20, 0.80, 0.56, (255, 255, 255, 90)),
        (0.25, 0.30, 0.75, 0.66, (255, 255, 255, 160)),
        (0.20, 0.40, 0.70, 0.80, (255, 255, 255, 255)),
    ]
    for x0, y0, x1, y1, fill in cards:
        layer = Image.new("RGBA", (W, W), (0, 0, 0, 0))
        ImageDraw.Draw(layer).rounded_rectangle([x0 * W, y0 * W, x1 * W, y1 * W], radius=int(W * 0.07), fill=fill)
        img = Image.alpha_composite(img, layer)
    d = ImageDraw.Draw(img)
    # a small accent dot on the front card
    r = W * 0.06
    cx, cy = W * 0.32, W * 0.52
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(75, 75, 200, 255))
    return img.resize((size, size), Image.LANCZOS)

for n in (16, 32, 48, 128):
    icon(n).save(f"icons/icon{n}.png")
print("icons written")
