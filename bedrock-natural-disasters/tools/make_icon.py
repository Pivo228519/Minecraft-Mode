#!/usr/bin/env python3
"""Рисует простую иконку 128x128 для паков Natural Disasters (без внешних библиотек)."""
import math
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


def make_icon():
    px = [[(0, 0, 0) for _ in range(SIZE)] for _ in range(SIZE)]

    top = (18, 24, 38)
    bottom = (62, 82, 104)
    for y in range(SIZE):
        t = y / (SIZE - 1)
        col = mix(top, bottom, t)
        for x in range(SIZE):
            px[y][x] = col

    # тёмная туча сверху
    for y in range(0, 34):
        for x in range(SIZE):
            dx = (x - 64) / 56.0
            dy = (y - 12) / 20.0
            if dx * dx + dy * dy < 1.0:
                shade = 0.75 + 0.25 * math.sin(x * 0.35 + y * 0.2)
                px[y][x] = (int(38 * shade), int(48 * shade), int(64 * shade))

    # земля внизу
    for y in range(112, SIZE):
        for x in range(SIZE):
            t = (y - 112) / 15.0
            px[y][x] = mix((52, 96, 58), (34, 62, 40), t)

    # след дождя
    for i in range(46):
        x0 = (i * 53 + 7) % 150 - 12
        y0 = 34 + (i * 37) % 84
        for k in range(5):
            x, y = x0 + 5 - k, y0 + k
            if 0 <= x < SIZE and 0 <= y < 112:
                px[y][x] = (111, 168, 220)

    # воронка торнадо
    for y in range(30, 112):
        t = (y - 30) / 81.0
        cx = 64 + math.sin(y * 0.09) * (7 - 5 * t)
        half = 5 + t * 30 * (0.75 + 0.25 * math.sin(y * 0.35))
        for x in range(int(cx - half), int(cx + half) + 1):
            if 0 <= x < SIZE:
                u = (x - (cx - half)) / max(1.0, 2 * half)
                if u < 0.0 or u > 1.0:
                    continue
                shade = 0.55 + 0.45 * math.sin(math.pi * u)
                v = 0.85 + 0.15 * math.sin(y * 0.5)
                c = int(150 * shade * v)
                px[y][x] = (c, c + 4, c + 14)

    # молния справа от тучи
    bolt = [(96, 24), (88, 44), (96, 46), (84, 66), (92, 68), (80, 88)]
    for (x0, y0), (x1, y1) in zip(bolt, bolt[1:]):
        steps = max(abs(x1 - x0), abs(y1 - y0))
        for s in range(steps + 1):
            tt = s / max(1, steps)
            x = int(round(x0 + (x1 - x0) * tt))
            y = int(round(y0 + (y1 - y0) * tt))
            for dx in range(-2, 3):
                for dy in range(-1, 2):
                    xx, yy = x + dx, y + dy
                    if 0 <= xx < SIZE and 0 <= yy < SIZE:
                        px[yy][xx] = (255, 236, 120) if abs(dx) <= 1 and abs(dy) <= 0 else (255, 205, 60)

    return px


if __name__ == "__main__":
    icon = make_icon()
    out = [
        os.path.join(ROOT, "NaturalDisasters_BP", "pack_icon.png"),
        os.path.join(ROOT, "NaturalDisasters_RP", "pack_icon.png"),
    ]
    for path in out:
        write_png(path, SIZE, SIZE, icon)
        print("written", path, os.path.getsize(path), "bytes")
