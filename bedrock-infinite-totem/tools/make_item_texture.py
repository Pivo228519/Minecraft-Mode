#!/usr/bin/env python3
"""Рисует иконку 16x16 для предмета infinite_totem:infinite_totem (без внешних библиотек)."""
import os
import struct
import zlib

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "InfiniteTotem_RP", "textures", "items", "infinite_totem.png")

# '.' — прозрачный, G — тёмная обводка, g — золото, l — светлое золото,
# e — изумрудные глаза, d — тёмное золото (тени).
PALETTE = {
    ".": (0, 0, 0, 0),
    "G": (126, 82, 16, 255),
    "g": (220, 162, 42, 255),
    "l": (255, 228, 128, 255),
    "e": (48, 204, 122, 255),
    "d": (148, 96, 24, 255),
}

GRID = [
    "................",
    ".....GGGGGG.....",
    "....GllllllG....",
    "...GlgggggglG...",
    "...GlgeggeglG...",
    "...GlgeggeglG...",
    "...GlgggggglG...",
    "....GggddggG....",
    "..GGGggggggGGG..",
    ".GllggggggggllG.",
    ".GlgggddggggglG.",
    "..GGggggggggGG..",
    "....GggggggG....",
    "....GggGgggG....",
    "....GggG.GggG...",
    ".....GG...GG....",
]


def write_png_rgba(path, width, height, rows):
    raw = b"".join(b"\x00" + bytes(channel for px in row for channel in px) for row in rows)

    def chunk(tag, data):
        return (
            struct.pack(">I", len(data))
            + tag
            + data
            + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
        )

    png = (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0))
        + chunk(b"IDAT", zlib.compress(raw, 9))
        + chunk(b"IEND", b"")
    )
    with open(path, "wb") as f:
        f.write(png)


def build():
    rows = []
    for line in GRID:
        if len(line) != 16:
            raise ValueError("Строка иконки должна быть длиной 16: " + line)
        rows.append([PALETTE[ch] for ch in line])
    if len(rows) != 16:
        raise ValueError("Иконка должна быть 16x16")
    return rows


if __name__ == "__main__":
    rows = build()
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    write_png_rgba(OUT, 16, 16, rows)
    print("written", OUT, os.path.getsize(OUT), "bytes")
