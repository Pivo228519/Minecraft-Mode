#!/usr/bin/env python3
"""Готовит иконку 16x16 для предмета infinite_totem:infinite_totem.

Основа — точная копия оригинальной ванильной текстуры тотема бессмертия
(minecraft:totem_of_undying, 16x16), файл tools/vanilla_totem_of_undying.png.
Зачарованный вид даёт компонент предмета "minecraft:glint": true, поэтому
сама текстура не перекрашивается.
"""
import os
import struct

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "tools", "vanilla_totem_of_undying.png")
OUT = os.path.join(ROOT, "InfiniteTotem_RP", "textures", "items", "infinite_totem.png")
PNG_SIG = b"\x89PNG\r\n\x1a\n"


def check_png(data, label):
    if data[:8] != PNG_SIG:
        raise ValueError("Не PNG: " + label)
    width, height = struct.unpack(">II", data[16:24])
    if width != 16 or height != 16:
        raise ValueError("Текстура должна быть 16x16, а не " + str(width) + "x" + str(height) + ": " + label)


if __name__ == "__main__":
    with open(SRC, "rb") as f:
        data = f.read()
    check_png(data, SRC)
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "wb") as f:
        f.write(data)
    print("written", OUT, len(data), "bytes (копия ванильной текстуры 16x16)")
