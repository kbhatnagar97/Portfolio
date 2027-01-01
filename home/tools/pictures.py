#!/usr/bin/env python3
"""Saves pictures as the smallest WebP that nobody can tell from the original.

usage: pictures.py [--wide 512] [--into folder] picture ...

Tries one quality after another and keeps the first that is close enough (ALIKE, NEAR). The WebP lies beside the picture, or in the folder.
"""
import argparse
import io
from pathlib import Path

import numpy as np
from PIL import Image

ALIKE, NEAR = 0.985, 39.5  # structure, where 1 is the same picture, and decibels between the two
QUALITIES = range(60, 97, 4)
WINDOW = 8  # dots along each side of the patches that are compared


def light(image):
    return np.asarray(image.convert('RGB'), dtype=np.float64) @ (0.299, 0.587, 0.114)


def patches(a, n=WINDOW):
    c = np.pad(a, ((1, 0), (1, 0))).cumsum(0).cumsum(1)
    return (c[n:, n:] - c[:-n, n:] - c[n:, :-n] + c[:-n, :-n]) / (n * n)


def alike(x, y):
    mx, my = patches(x), patches(y)
    vx, vy, both = patches(x * x) - mx * mx, patches(y * y) - my * my, patches(x * y) - mx * my
    a, b = (0.01 * 255) ** 2, (0.03 * 255) ** 2
    return float((((2 * mx * my + a) * (2 * both + b)) / ((mx * mx + my * my + a) * (vx + vy + b))).mean())


def near(a, b):
    miss = ((np.asarray(a.convert('RGB'), dtype=np.float64) - np.asarray(b.convert('RGB'), dtype=np.float64)) ** 2).mean()
    return 99.0 if miss == 0 else float(10 * np.log10(255 ** 2 / miss))


def smallest(image):
    original = light(image)
    for quality in QUALITIES:
        kept = io.BytesIO()
        image.save(kept, 'WEBP', quality=quality, method=6)
        again = Image.open(kept)
        if alike(original, light(again)) >= ALIKE and near(image, again) >= NEAR:
            break
    return kept.getvalue(), quality


def main():
    ask = argparse.ArgumentParser()
    ask.add_argument('--wide', type=int)
    ask.add_argument('--into', type=Path)
    ask.add_argument('pictures', nargs='+', type=Path)
    asked = ask.parse_args()
    for path in asked.pictures:
        image = Image.open(path).convert('RGB')
        if asked.wide and image.width > asked.wide:
            image = image.resize((asked.wide, round(image.height * asked.wide / image.width)), Image.LANCZOS)
        folder = asked.into or path.parent
        folder.mkdir(parents=True, exist_ok=True)
        data, quality = smallest(image)
        (folder / f'{path.stem}.webp').write_bytes(data)
        print(f'{path.name:32} {path.stat().st_size:8} -> {len(data):8}  quality {quality}')


if __name__ == '__main__':
    main()
