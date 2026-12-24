#!/usr/bin/env python3
"""Рисует кодом иконки паков (128x128) и текстуру предмета «Эволюция» (16x16).
Без внешних библиотек и без генерации изображений."""
import math
import os
import struct
import zlib

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ICON_SIZE = 128
ITEM_SIZE = 16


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


def rect(px, size, x0, y0, x1, y1, color):
    for y in range(max(0, y0), min(size, y1)):
        for x in range(max(0, x0), min(size, x1)):
            px[y][x] = color


def ellipse(px, size, cx, cy, rx, ry, color):
    for y in range(max(0, int(cy - ry)), min(size, int(cy + ry) + 1)):
        for x in range(max(0, int(cx - rx)), min(size, int(cx + rx) + 1)):
            dx = (x - cx) / max(1.0, rx)
            dy = (y - cy) / max(1.0, ry)
            if dx * dx + dy * dy <= 1.0:
                px[y][x] = color


def make_icon():
    size = ICON_SIZE
    px = [[(0, 0, 0) for _ in range(size)] for _ in range(size)]

    # Тёмно-зелёный фон с градиентом.
    for y in range(size):
        t = y / (size - 1)
        col = mix((16, 30, 22), (38, 74, 48), t)
        for x in range(size):
            px[y][x] = col

    # Зелёное свечение в центре.
    for y in range(size):
        for x in range(size):
            dx = (x - 64) / 60.0
            dy = (y - 64) / 60.0
            d = dx * dx + dy * dy
            if d < 1.0:
                px[y][x] = mix(px[y][x], (110, 220, 120), (1.0 - d) * 0.35)

    # Спираль эволюции: от зелёной в центре к красной снаружи.
    green = (96, 226, 104)
    green_dark = (44, 140, 62)
    red = (238, 70, 70)
    for step in range(1600):
        t = step / 1600.0
        angle = t * math.pi * 6.0
        radius = 10 + t * 44
        cx = 64 + radius * math.cos(angle)
        cy = 64 + radius * math.sin(angle) * 0.92
        color = mix(green, red, t)
        r = 4.4 - t * 1.2
        ellipse(px, size, cx, cy, r, r, color)

    # Центральное «ядро» эволюции.
    ellipse(px, size, 64, 64, 11, 11, green_dark)
    ellipse(px, size, 64, 64, 8, 8, (20, 60, 34))
    ellipse(px, size, 61, 61, 3, 3, (190, 255, 200))

    # Искры по углам.
    for sx, sy in [(24, 26), (104, 30), (22, 100), (106, 98)]:
        ellipse(px, size, sx, sy, 3, 3, red if sx > 64 else green)

    return px


def make_item_texture():
    size = ITEM_SIZE
    px = [[(0, 0, 0) for _ in range(size)] for _ in range(size)]
    # Тёмная рамка и фон.
    rect(px, size, 0, 0, size, size, (26, 44, 32))
    rect(px, size, 1, 1, size - 1, size - 1, (18, 32, 24))

    green = (96, 226, 104)
    green_mid = (58, 170, 78)
    red = (232, 78, 78)
    bright = (196, 255, 204)

    # Внешнее кольцо эволюции.
    ring = [
        (7, 2), (8, 2), (9, 3), (10, 4), (11, 5), (12, 7), (12, 8),
        (13, 9), (12, 10), (11, 11), (10, 12), (9, 13), (8, 13),
        (7, 13), (6, 12), (5, 11), (4, 10), (3, 9), (2, 8), (3, 7),
        (4, 6), (5, 5), (6, 4), (6, 3),
    ]
    for x, y in ring:
        px[y][x] = green

    # Внутренний виток.
    inner = [
        (7, 5), (8, 5), (9, 6), (10, 7), (10, 8),
        (9, 9), (8, 10), (7, 10), (6, 9), (5, 8), (6, 7),
    ]
    for x, y in inner:
        px[y][x] = green_mid

    # Ядро.
    rect(px, size, 7, 7, 9, 9, bright)
    px[7][7] = (30, 80, 44)
    px[8][8] = red

    # Красные искры: рост угрозы.
    for x, y in [(2, 2), (13, 3), (2, 13), (13, 12), (4, 4)]:
        px[y][x] = red

    return px


if __name__ == "__main__":
    icon = make_icon()
    for path in [
        os.path.join(ROOT, "EvolvingMobs_BP", "pack_icon.png"),
        os.path.join(ROOT, "EvolvingMobs_RP", "pack_icon.png"),
    ]:
        os.makedirs(os.path.dirname(path), exist_ok=True)
        write_png(path, ICON_SIZE, ICON_SIZE, icon)
        print("written", path, os.path.getsize(path), "bytes")

    item = make_item_texture()
    item_path = os.path.join(ROOT, "EvolvingMobs_RP", "textures", "items", "evolution.png")
    os.makedirs(os.path.dirname(item_path), exist_ok=True)
    write_png(item_path, ITEM_SIZE, ITEM_SIZE, item)
    print("written", item_path, os.path.getsize(item_path), "bytes")
