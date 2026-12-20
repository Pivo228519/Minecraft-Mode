#!/usr/bin/env python3
"""Рисует текстуры частиц для бедствий (только кодом, без генераторов)."""
import os
import math
import struct
import zlib

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, "NaturalDisasters_RP", "textures", "particle")


def write_png(path, w, h, rows):
    # rows: list of rows, each row list of (r,g,b,a)
    raw = b"".join(b"\x00" + bytes(c for px in row for c in px) for row in rows)
    def chunk(tag, data):
        return (struct.pack(">I", len(data)) + tag + data +
                struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF))
    png = (b"\x89PNG\r\n\x1a\n"
           + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0))
           + chunk(b"IDAT", zlib.compress(raw, 9))
           + chunk(b"IEND", b""))
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as f:
        f.write(png)


def clamp(v, a, b):
    return max(a, min(b, v))


def tornado_funnel(w=64, h=64):
    rows = []
    for y in range(h):
        row = []
        # y=0 низ (узко), y=h-1 верх (широко)
        t = y / (h - 1)
        half = 2.5 + t * 26.0
        cx = w / 2.0
        for x in range(w):
            dx = x - cx
            u = dx / max(0.5, half)  # -1..1
            inside = abs(u) <= 1.0
            if not inside:
                row.append((0, 0, 0, 0))
                continue
            # спиральные полосы
            ang = math.atan2(dx, (y - h / 2.0) + 0.001)
            spiral = math.sin(ang * 3 + t * 6.0 + dx * 0.3)
            # градиент плотности: плотнее к центру
            dens = 1.0 - abs(u) * 0.7
            dens *= 0.55 + 0.45 * (0.5 + 0.5 * spiral)
            # цвет: тёмно-серый с голубоватым оттенком
            r = int(70 * dens + 10)
            g = int(78 * dens + 12)
            b = int(92 * dens + 18)
            a = int(clamp(dens * 200, 0, 220))
            # края мягче
            edge = 1.0 - abs(u)
            a = int(a * (0.4 + 0.6 * edge))
            row.append((r, g, b, a))
        rows.append(row)
    return rows, w, h


def meteor_core(w=32, h=32):
    rows = []
    cx, cy = w / 2.0, h / 2.0
    for y in range(h):
        row = []
        for x in range(w):
            dx = (x + 0.5 - cx) / (w / 2.0)
            dy = (y + 0.5 - cy) / (h / 2.0)
            r2 = dx * dx + dy * dy
            if r2 > 1.0:
                row.append((0, 0, 0, 0))
                continue
            # камень: тёмно-коричневый
            base = 0.55 + 0.45 * (1.0 - r2)
            rr = int(60 + 40 * base)
            gg = int(40 + 30 * base)
            bb = int(30 + 20 * base)
            # трещины (шум)
            crack = math.sin(x * 1.7 + y * 2.3) * math.cos(x * 0.9 - y * 1.4)
            if crack > 0.55:
                # раскалённая трещина
                glow = (crack - 0.55) / 0.45
                rr = int(rr + (255 - rr) * glow)
                gg = int(gg + (140 - gg) * glow)
                bb = int(bb + (40 - bb) * glow)
            # яркое ядро
            if r2 < 0.25:
                k = 1.0 - r2 / 0.25
                rr = int(rr + (255 - rr) * k * 0.6)
                gg = int(gg + (200 - gg) * k * 0.4)
            a = int(clamp(180 + 75 * (1.0 - r2), 0, 255))
            row.append((rr, gg, bb, a))
        rows.append(row)
    return rows, w, h


def meteor_trail(w=32, h=32):
    rows = []
    for y in range(h):
        row = []
        for x in range(w):
            # хвост тянется вниз: ярче сверху
            t = 1.0 - y / (h - 1)
            cx = w / 2.0
            dx = abs(x + 0.5 - cx) / (w / 2.0)
            # конус хвоста
            width = 0.35 + 0.65 * t
            if dx > width:
                row.append((0, 0, 0, 0))
                continue
            dens = (1.0 - dx / max(0.01, width)) * t
            # цвет: жёлто-оранжево-красный
            rr = int(255 * dens + 40 * (1 - dens))
            gg = int(180 * dens * dens + 60 * (1 - dens))
            bb = int(60 * dens * dens)
            a = int(clamp(dens * 230, 0, 240))
            row.append((rr, gg, bb, a))
        rows.append(row)
    return rows, w, h


def cyclone_wind(w=32, h=32):
    rows = []
    cx, cy = w / 2.0, h / 2.0
    for y in range(h):
        row = []
        for x in range(w):
            dx = (x + 0.5 - cx) / (w / 2.0)
            dy = (y + 0.5 - cy) / (h / 2.0)
            r = math.hypot(dx, dy)
            if r > 1.0:
                row.append((0, 0, 0, 0))
                continue
            ang = math.atan2(dy, dx)
            # спираль
            spiral = math.sin(ang * 2 + r * 6.0)
            dens = (1.0 - r) * (0.4 + 0.6 * (0.5 + 0.5 * spiral))
            rr = int(180 * dens + 40)
            gg = int(200 * dens + 40)
            bb = int(230 * dens + 25)
            a = int(clamp(dens * 170, 0, 200))
            row.append((rr, gg, bb, a))
        rows.append(row)
    return rows, w, h


def lightning(w=32, h=32):
    rows = []
    # простой зигзаг молнии
    pts = [(16, 2), (12, 10), (18, 12), (10, 22), (16, 24), (12, 30)]
    # растр
    grid = [[(0, 0, 0, 0) for _ in range(w)] for _ in range(h)]
    for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
        steps = max(abs(x1 - x0), abs(y1 - y0))
        for s in range(steps + 1):
            tt = s / max(1, steps)
            x = int(round(x0 + (x1 - x0) * tt))
            y = int(round(y0 + (y1 - y0) * tt))
            for dx in range(-1, 2):
                for dy in range(-1, 2):
                    xx, yy = x + dx, y + dy
                    if 0 <= xx < w and 0 <= yy < h:
                        if abs(dx) + abs(dy) <= 1:
                            grid[yy][xx] = (255, 245, 150, 255)
                        else:
                            if grid[yy][xx][3] == 0:
                                grid[yy][xx] = (255, 210, 80, 160)
    # свечение вокруг
    for y in range(h):
        for x in range(w):
            if grid[y][x][3] == 0:
                # проверяем соседей
                near = False
                for dx in range(-2, 3):
                    for dy in range(-2, 3):
                        xx, yy = x + dx, y + dy
                        if 0 <= xx < w and 0 <= yy < h and grid[yy][xx][3] == 255:
                            near = True
                if near:
                    grid[y][x] = (255, 220, 100, 70)
    rows = grid
    return rows, w, h


def dust(w=32, h=32):
    rows = []
    cx, cy = w / 2.0, h / 2.0
    for y in range(h):
        row = []
        for x in range(w):
            dx = (x + 0.5 - cx) / (w / 2.0)
            dy = (y + 0.5 - cy) / (h / 2.0)
            r = math.hypot(dx, dy)
            if r > 1.0:
                row.append((0, 0, 0, 0))
                continue
            n = (math.sin(x * 0.9 + y * 1.3) + math.sin(x * 0.4 - y * 0.7)) * 0.5
            dens = (1.0 - r) * (0.5 + 0.5 * n)
            dens = clamp(dens, 0, 1)
            rr = int(140 * dens + 60)
            gg = int(110 * dens + 50)
            bb = int(70 * dens + 40)
            a = int(clamp(dens * 180, 0, 200))
            row.append((rr, gg, bb, a))
        rows.append(row)
    return rows, w, h


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    items = [
        ("nd_tornado_funnel.png", tornado_funnel()),
        ("nd_meteor_core.png", meteor_core()),
        ("nd_meteor_trail.png", meteor_trail()),
        ("nd_cyclone_wind.png", cyclone_wind()),
        ("nd_lightning.png", lightning()),
        ("nd_dust.png", dust()),
    ]
    for name, (rows, w, h) in items:
        path = os.path.join(OUT_DIR, name)
        write_png(path, w, h, rows)
        print("written", path, os.path.getsize(path), "bytes")


if __name__ == "__main__":
    main()
