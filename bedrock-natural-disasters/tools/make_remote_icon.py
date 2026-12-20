#!/usr/bin/env python3
"""Рисует иконку 16x16 для предмета «Пульт бедствий» (без внешних библиотек)."""
import os
import struct
import zlib

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SIZE = 16
OUT = os.path.join(ROOT, "NaturalDisasters_RP", "textures", "items", "nd_disaster_remote.png")

# Палитра
K = (24, 26, 34)      # корпус
D = (52, 56, 70)      # светлый корпус
G = (120, 126, 144)   # кромка
R = (224, 52, 52)     # красная кнопка
r = (255, 120, 96)    # блик кнопки
Y = (255, 214, 64)    # молния
W = (255, 244, 180)   # блик молнии
B = (60, 70, 92)      # экран
T = (0, 0, 0, 0)      # прозрачный фон

# 16x16 пиксель-арт: пульт с антенной, экраном с молнией и красной кнопкой
ART = [
    "......K.........",
    ".....KRK........",
    "......K.........",
    "..KKKKKKKKKKK...",
    "..KDDDDDDDDDK...",
    "..KDGGGGGGGDK...",
    "..KDKBBBBBKDK...",
    "..KDKBYYYBKDK...",
    "..KDKBYWYBKDK...",
    "..KDKBYYYBKDK...",
    "..KDKBBBBBKDK...",
    "..KDGGGGGGGDK...",
    "..KDDDDDRRDDK...",
    "..KDDDDDrRDDK...",
    "..KKKKKKKKKKK...",
    "................",
]

COLORS = {
    "K": K, "D": D, "G": G, "R": R, "r": r,
    "Y": Y, "W": W, "B": B, ".": T,
}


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
        + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0))
        + chunk(b"IDAT", zlib.compress(raw, 9))
        + chunk(b"IEND", b"")
    )
    with open(path, "wb") as f:
        f.write(png)


def main():
    rows = []
    for line in ART:
        row = []
        for ch in line.ljust(SIZE, ".")[:SIZE]:
            r, g, b = COLORS[ch][:3]
            alpha = 0 if ch == "." else 255
            row.append((r, g, b, alpha))
        rows.append(row)

    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    write_png(OUT, SIZE, SIZE, rows)
    print("written", OUT, os.path.getsize(OUT), "bytes")


if __name__ == "__main__":
    main()
