#!/usr/bin/env python3
"""Рисует иконку 128x128 для паков «Бесконечный тотем» (без внешних библиотек)."""
import os
import struct
import zlib

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SIZE = 128


def write_png(path, w, h, rows):
    raw = b"".join(b"\x00" + bytes(c for px in row for c in px) for row in rows)

    def chunk(tag, data):
        return (
            struct.pack(">I", len(data))
            + tag
            + data
            + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
        )

    png = (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0))
        + chunk(b"IDAT", zlib.compress(raw, 9))
        + chunk(b"IEND", b"")
    )
    with open(path, "wb") as f:
        f.write(png)


def lerp(a, b, t):
    return int(a + (b - a) * t)


def mix(c1, c2, t):
    return (lerp(c1[0], c2[0], t), lerp(c1[1], c2[1], t), lerp(c1[2], c2[2], t))


def rect(px, x0, y0, x1, y1, color):
    for y in range(max(0, y0), min(SIZE, y1)):
        for x in range(max(0, x0), min(SIZE, x1)):
            px[y][x] = color


def ellipse(px, cx, cy, rx, ry, color):
    for y in range(max(0, int(cy - ry)), min(SIZE, int(cy + ry) + 1)):
        for x in range(max(0, int(cx - rx)), min(SIZE, int(cx + rx) + 1)):
            dx = (x - cx) / max(1.0, rx)
            dy = (y - cy) / max(1.0, ry)
            if dx * dx + dy * dy <= 1.0:
                px[y][x] = color


def make_icon():
    px = [[(0, 0, 0) for _ in range(SIZE)] for _ in range(SIZE)]

    # Тёмный бирюзовый фон с лёгким градиентом.
    top = (14, 38, 44)
    bottom = (28, 78, 78)
    for y in range(SIZE):
        t = y / (SIZE - 1)
        col = mix(top, bottom, t)
        for x in range(SIZE):
            px[y][x] = col

    # Мягкое золотое свечение в центре.
    for y in range(SIZE):
        for x in range(SIZE):
            dx = (x - 64) / 54.0
            dy = (y - 62) / 58.0
            d = dx * dx + dy * dy
            if d < 1.0:
                glow = (1.0 - d) * 0.45
                px[y][x] = mix(px[y][x], (255, 208, 80), glow)

    gold = (242, 190, 54)
    gold_dark = (186, 128, 26)
    gold_light = (255, 232, 130)
    emerald = (48, 196, 112)

    # Тело идола.
    rect(px, 50, 62, 78, 112, gold)
    rect(px, 47, 96, 81, 114, gold_dark)
    rect(px, 53, 66, 58, 108, gold_light)

    # Руки.
    rect(px, 28, 64, 50, 78, gold)
    rect(px, 78, 64, 100, 78, gold)
    rect(px, 28, 74, 50, 78, gold_dark)
    rect(px, 78, 74, 100, 78, gold_dark)

    # Голова.
    rect(px, 42, 20, 86, 62, gold)
    rect(px, 47, 24, 81, 30, gold_light)
    rect(px, 42, 54, 86, 62, gold_dark)

    # Глаза-изумруды.
    rect(px, 50, 36, 60, 47, emerald)
    rect(px, 68, 36, 78, 47, emerald)
    rect(px, 53, 39, 57, 43, (170, 255, 200))
    rect(px, 71, 39, 75, 43, (170, 255, 200))

    # Рот.
    rect(px, 54, 52, 74, 56, gold_dark)

    # Ноги.
    rect(px, 52, 112, 60, 122, gold_dark)
    rect(px, 68, 112, 76, 122, gold_dark)

    # Искры вокруг.
    for sx, sy in [(22, 30), (104, 34), (18, 96), (108, 92), (64, 10)]:
        rect(px, sx - 1, sy - 1, sx + 2, sy + 2, gold_light)

    return px


if __name__ == "__main__":
    icon = make_icon()
    out = [
        os.path.join(ROOT, "InfiniteTotem_BP", "pack_icon.png"),
        os.path.join(ROOT, "InfiniteTotem_RP", "pack_icon.png"),
    ]
    for path in out:
        write_png(path, SIZE, SIZE, icon)
        print("written", path, os.path.getsize(path), "bytes")
