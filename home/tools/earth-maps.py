"""Makes the four Earth maps the home page uses from NASA originals.

    python3 earth-maps.py <folder with the originals> <home/public/home/img/earth>

Originals, all free to use (see home/public/home/img/earth/SOURCES.md for the addresses):
  day21.jpg    Blue Marble Next Generation, December, 21600 px
  night.jpg    Black Marble 2016, 3 km
  cloudy.tif, clear.tif   the same Earth with and without clouds (SVS 3615)
  h_<column>_<row>.png    ASTER elevation in colors, eight tiles, with cm.xml as the key
"""
import re
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

Image.MAX_IMAGE_PIXELS = None
FULL = (8192, 4096)
LARGE = (4096, 2048)
SMALL = (2048, 1024)
WATER_GAP = 24  # heights start here, so 0 can mean "water"


def load(path: Path, size=FULL, mode="RGB") -> np.ndarray:
    image = Image.open(path)
    if path.suffix == ".jpg":
        image.draft(mode, size)
    return np.asarray(image.convert(mode).resize(size, Image.LANCZOS), dtype=np.float32) / 255


def save(name: str, pixels: np.ndarray, out: Path, quality: int) -> None:
    image = Image.fromarray((np.clip(pixels, 0, 1) * 255 + 0.5).astype(np.uint8))
    for size, tag in ((LARGE, "4k"), (SMALL, "2k")):
        scaled = image.resize(size, Image.LANCZOS)
        if image.mode == "RGB" or size == LARGE:
            scaled.save(out / f"{name}-{tag}.webp", quality=quality, method=4)
        else:
            scaled.save(out / f"{name}-{tag}.jpg", quality=quality, optimize=True)


def day(src: Path) -> np.ndarray:
    """A touch more light, so deep water is blue and not black."""
    pixels = load(src / "day21.jpg")
    return np.clip(pixels**0.9 * 1.04 + np.array([0.0, 0.006, 0.018]), 0, 1)


def night(src: Path) -> np.ndarray:
    """City lights only: warm light, minus the blue moonlit ground."""
    pixels = load(src / "night.jpg")
    lights = (pixels[..., 0] + pixels[..., 1]) / 2 - pixels[..., 2] * 0.55 - 0.06
    return np.clip(lights * 1.7, 0, 1) ** 0.8


def clouds(src: Path) -> np.ndarray:
    """What was laid over the clear Earth to get the cloudy one."""
    cloudy, clear = load(src / "cloudy.tif"), load(src / "clear.tif")
    room = np.maximum(1 - clear, 0.04)
    cover = np.min((cloudy - clear) / room, axis=2)
    already_white = np.clip((np.min(clear, axis=2) - 0.45) / 0.25, 0, 1)
    cover = np.clip((cover - 0.07) / 0.8, 0, 1) * (1 - already_white)
    soft = Image.fromarray((cover * 255).astype(np.uint8)).filter(ImageFilter.MedianFilter(3))
    return np.asarray(soft, dtype=np.float32) / 255


def height(src: Path) -> np.ndarray:
    """Turns the elevation colors back into metres. 0 is water, land runs from WATER_GAP to 255."""
    key = re.findall(r'rgb="(\d+),(\d+),(\d+)" transparent="false" sourceValue="[\[(](-?\d+)', (src / "cm.xml").read_text())
    table = np.zeros((256**3,), dtype=np.float32)
    for red, green, blue, metres in key:
        table[(int(red) << 16) | (int(green) << 8) | int(blue)] = max(1, float(metres))
    rows = [np.hstack([np.asarray(Image.open(src / f"h_{i}_{j}.png").convert("RGBA")) for i in range(4)]) for j in (1, 0)]
    tiles = np.vstack(rows).astype(np.int32)
    metres = table[(tiles[..., 0] << 16) | (tiles[..., 1] << 8) | tiles[..., 2]]
    metres[tiles[..., 3] < 128] = 0
    land = metres > 0
    scaled = np.clip(metres / 7000, 0, 1) ** 0.7
    print("height: colors matched on land", f"{land.mean():.1%}", "top", metres.max())
    return np.where(land, (WATER_GAP + scaled * (255 - WATER_GAP)) / 255, 0)


def main() -> None:
    src, out = Path(sys.argv[1]), Path(sys.argv[2])
    out.mkdir(parents=True, exist_ok=True)
    save("day", day(src), out, 80)
    save("night", night(src), out, 80)
    save("clouds", clouds(src), out, 78)
    save("height", height(src), out, 84)


if __name__ == "__main__":
    main()
