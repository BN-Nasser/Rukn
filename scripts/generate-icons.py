#!/usr/bin/env python3
"""Regenerate every Rukn icon binary from the master SVG.

Master artwork: resources/icon.svg  (mihrab arch + crescent + open mushaf,
emerald tile, champagne gold).  Edit the SVG, then run:

    pip install cairosvg pillow
    python3 scripts/generate-icons.py

Outputs (same filenames/paths the build configs already expect):
  Electron/Linux/Windows/macOS icons, tray icons, appx tiles,
  renderer + website logos, Android launcher icons and splash screens.
"""
from pathlib import Path

import cairosvg
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
MASTER = ROOT / "resources" / "icon.svg"
EMERALD = (5, 38, 28, 255)


def render(size: int) -> Image.Image:
    png = cairosvg.svg2png(
        url=str(MASTER), output_width=size, output_height=size
    )
    from io import BytesIO

    return Image.open(BytesIO(png)).convert("RGBA")


def save(img: Image.Image, rel: str) -> None:
    path = ROOT / rel
    path.parent.mkdir(parents=True, exist_ok=True)
    img.save(path)
    print("wrote", rel, img.size)


def on_emerald(width: int, height: int, icon_fraction: float) -> Image.Image:
    """Icon centred on a deep-emerald gradient (tiles / splash screens)."""
    canvas = Image.new("RGBA", (width, height), EMERALD)
    grad = Image.linear_gradient("L").resize((width, height))
    dark = Image.new("RGBA", (width, height), (2, 20, 14, 255))
    canvas = Image.composite(dark, canvas, grad.point(lambda v: v // 2))
    side = int(min(width, height) * icon_fraction)
    icon = render(side)
    canvas.alpha_composite(icon, ((width - side) // 2, (height - side) // 2))
    return canvas


def main() -> None:
    master = render(1024)

    # --- Desktop / store / docs -------------------------------------------
    save(master, "resources/icon.png")
    save(render(512), "resources/rukn-logo.png")
    save(master, "website/assets/icon.png")
    for size in (16, 32, 48, 64, 128, 256, 512):
        save(render(size), f"resources/icons/{size}x{size}.png")
    save(render(256), "resources/icons/icon.png")
    save(render(512), "resources/icons/icon@2x.png")
    for name, size in (
        ("tray-16.png", 16),
        ("tray-22x22.png", 22),
        ("tray-24x24.png", 24),
        ("tray-32x32.png", 32),
        ("tray.png", 32),
    ):
        save(render(size), f"resources/icons/{name}")

    ico_sizes = [(16, 16), (24, 24), (32, 32), (48, 48), (64, 64),
                 (128, 128), (256, 256)]
    master.save(ROOT / "resources/icons/icon.ico", format="ICO",
                sizes=ico_sizes)
    print("wrote resources/icons/icon.ico", ico_sizes)
    master.save(ROOT / "resources/icons/icon.icns", format="ICNS",
                sizes=[(16, 16), (32, 32), (64, 64), (128, 128),
                       (256, 256), (512, 512), (1024, 1024)])
    print("wrote resources/icons/icon.icns")

    # --- Windows appx tiles -------------------------------------------------
    for name, w, h in (
        ("BadgeLogo.png", 24, 24),
        ("SmallTile.png", 71, 71),
        ("Square44x44Logo.png", 44, 44),
        ("Square150x150Logo.png", 150, 150),
        ("StoreLogo.png", 50, 50),
        ("LargeTile.png", 310, 310),
        ("Wide310x150Logo.png", 310, 150),
        ("SplashScreen.png", 620, 300),
    ):
        save(on_emerald(w, h, 0.92 if w == h else 0.8),
             f"resources/appx/{name}")

    # --- Renderer logos (SVG is what the UI imports; PNGs kept in sync) -----
    save(render(256), "renderer/public/logo.png")
    save(render(256), "renderer/public/logo-2.png")
    save(render(512), "renderer/src/assets/logo.png")
    save(render(512), "renderer/src/assets/logo-2.png")

    # --- Android launcher ---------------------------------------------------
    densities = {"mdpi": 48, "hdpi": 72, "xhdpi": 96,
                 "xxhdpi": 144, "xxxhdpi": 192}
    for density, size in densities.items():
        base = f"android/app/src/main/res/mipmap-{density}"
        save(render(size), f"{base}/ic_launcher.png")
        # round variant: circular mask
        round_icon = render(size)
        mask = Image.new("L", (size, size), 0)
        ImageDraw.Draw(mask).ellipse((0, 0, size, size), fill=255)
        round_icon.putalpha(mask)
        save(round_icon, f"{base}/ic_launcher_round.png")
        # adaptive foreground: full mark inside the 72/108 safe zone
        fg_size = int(size * 2.25)
        fg = Image.new("RGBA", (fg_size, fg_size), (0, 0, 0, 0))
        inner = render(int(fg_size * 0.72))
        offset = (fg_size - inner.width) // 2
        fg.alpha_composite(inner, (offset, offset))
        save(fg, f"{base}/ic_launcher_foreground.png")

    # --- Android splash screens ---------------------------------------------
    splashes = {
        "drawable/splash.png": (480, 320),
        "drawable-land-mdpi/splash.png": (480, 320),
        "drawable-land-hdpi/splash.png": (800, 480),
        "drawable-land-xhdpi/splash.png": (1280, 720),
        "drawable-land-xxhdpi/splash.png": (1600, 960),
        "drawable-land-xxxhdpi/splash.png": (1920, 1280),
        "drawable-port-mdpi/splash.png": (320, 480),
        "drawable-port-hdpi/splash.png": (480, 800),
        "drawable-port-xhdpi/splash.png": (720, 1280),
        "drawable-port-xxhdpi/splash.png": (960, 1600),
        "drawable-port-xxxhdpi/splash.png": (1280, 1920),
    }
    for rel, (w, h) in splashes.items():
        save(on_emerald(w, h, 0.42),
             f"android/app/src/main/res/{rel}")


if __name__ == "__main__":
    main()
