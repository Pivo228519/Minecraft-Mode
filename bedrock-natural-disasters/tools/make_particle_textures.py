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


def _hash(ix, iy, seed=1337):
    n = ix * 374761393 + iy * 668265263 + seed * 1274126177
    n = (n ^ (n >> 13)) * 1274126177
    return (n & 0x7fffffff) / 0x7fffffff


def _value_noise(x, y, seed=1337):
    ix = math.floor(x)
    iy = math.floor(y)
    fx = x - ix
    fy = y - iy
    ux = fx * fx * (3.0 - 2.0 * fx)
    uy = fy * fy * (3.0 - 2.0 * fy)
    a = _hash(ix, iy, seed)
    b = _hash(ix + 1, iy, seed)
    c = _hash(ix, iy + 1, seed)
    d = _hash(ix + 1, iy + 1, seed)
    return (a * (1 - ux) + b * ux) * (1 - uy) + (c * (1 - ux) + d * ux) * uy


def _fbm(x, y, octaves=5, seed=1337):
    v = 0.0
    amp = 0.5
    freq = 1.0
    total = 0.0
    for i in range(octaves):
        v += _value_noise(x * freq, y * freq, seed + i * 97) * amp
        total += amp
        amp *= 0.5
        freq *= 2.0
    return v / total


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


def meteor_core(w=64, h=64):
    rows = []
    cx, cy = w / 2.0, h / 2.0
    for y in range(h):
        row = []
        for x in range(w):
            dx = (x + 0.5 - cx) / (w / 2.0)
            dy = (y + 0.5 - cy) / (h / 2.0)
            r = math.hypot(dx, dy)
            ang = math.atan2(dy, dx)
            # неровная граница метеорита: смещение радиуса шумом (без периодики)
            edge_noise = _fbm(ang * 1.3 + 7.0, r * 2.0 + 3.0, octaves=4, seed=2027)
            shape_r = 0.82 + 0.16 * (edge_noise - 0.5)
            if r > shape_r + 0.06:
                row.append((0, 0, 0, 0))
                continue
            # мягкость края
            edge_soft = clamp((shape_r + 0.06 - r) / 0.12, 0.0, 1.0)

            # камень: разные тёмные оттенки серого
            stone = _fbm(x * 0.11 + 1.7, y * 0.11 + 9.3, octaves=5, seed=4011)
            base_gray = 28 + int(42 * stone)   # 28..70
            # лёгкий коричневатый оттенок
            rr = base_gray + int(6 * (1.0 - stone))
            gg = base_gray
            bb = base_gray - int(4 * stone)

            # трещины: тонкие тёмные линии (ridge-шум)
            crack_n = _fbm(x * 0.18 + 5.0, y * 0.18 - 2.0, octaves=4, seed=7717)
            ridge = 1.0 - abs(2.0 * crack_n - 1.0)
            ridge = ridge * ridge * ridge
            if ridge > 0.72:
                dark = (ridge - 0.72) / 0.28
                dark = clamp(dark, 0.0, 1.0)
                rr = int(rr * (1.0 - 0.85 * dark))
                gg = int(gg * (1.0 - 0.85 * dark))
                bb = int(bb * (1.0 - 0.85 * dark))

            # редкие раскалённые оранжевые прожилки
            vein_n = _fbm(x * 0.09 - 3.0, y * 0.09 + 4.0, octaves=3, seed=9001)
            if vein_n > 0.86:
                vg = (vein_n - 0.86) / 0.14
                vg = clamp(vg, 0.0, 1.0)
                rr = int(rr + (255 - rr) * vg * 0.9)
                gg = int(gg + (150 - gg) * vg * 0.7)
                bb = int(bb + (40 - bb) * vg * 0.3)

            # центр чуть ярче/горячее
            if r < 0.35:
                k = 1.0 - r / 0.35
                rr = int(rr + (220 - rr) * k * 0.35)
                gg = int(gg + (120 - gg) * k * 0.25)

            a = int(clamp((180 + 75 * (1.0 - r)) * edge_soft, 0, 255))
            row.append((rr, gg, bb, a))
        rows.append(row)
    return rows, w, h


def meteor_trail(w=32, h=32):
    rows = []
    for y in range(h):
        row = []
        for x in range(w):
            # хвост тянется вниз: ярче сверху (ближе к метеориту)
            t = 1.0 - y / (h - 1)
            cx = w / 2.0
            dx = (x + 0.5 - cx) / (w / 2.0)
            # конус хвоста, шире внизу
            width = 0.30 + 0.70 * (1.0 - t)
            adx = abs(dx)
            if adx > width:
                row.append((0, 0, 0, 0))
                continue
            # шум для языков пламени (непериодичный)
            flame = _fbm(x * 0.25 + 2.0, y * 0.22 - 1.0, octaves=4, seed=5531)
            dens = (1.0 - adx / max(0.01, width)) * (0.4 + 0.6 * t) * (0.7 + 0.3 * flame)
            dens = clamp(dens, 0.0, 1.0)
            # цвет: бело-жёлтое ядро -> оранжевый -> красный по краям
            if dens > 0.75:
                rr, gg, bb = 255, 240, 180
            elif dens > 0.45:
                rr = int(255)
                gg = int(150 + 90 * ((dens - 0.45) / 0.30))
                bb = int(30 + 40 * ((dens - 0.45) / 0.30))
            else:
                rr = int(200 + 55 * (dens / 0.45))
                gg = int(60 + 90 * (dens / 0.45))
                bb = int(20 + 10 * (dens / 0.45))
            a = int(clamp(dens * 235, 0, 245))
            row.append((rr, gg, bb, a))
        rows.append(row)
    return rows, w, h


def meteor_smoke(w=32, h=32):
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
            n = _fbm(x * 0.13 + 4.0, y * 0.13 - 6.0, octaves=4, seed=3313)
            dens = (1.0 - r) * (0.35 + 0.65 * n)
            dens = clamp(dens, 0.0, 1.0)
            # мягкий серый дым
            g = int(120 + 60 * dens)
            rr = g - 10
            gg = g
            bb = g + 5
            a = int(clamp(dens * 150, 0, 170))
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


def cloud_layer(w=256, h=256):
    # Детерминированные "массы" облака: неровные пушистые кучи, а не круг.
    masses = []
    seed = 7319
    for i in range(14):
        a = _hash(i, 3, seed) * math.tau
        r = 0.12 + 0.34 * _hash(i, 7, seed)
        cx = 0.5 + math.cos(a) * (0.05 + 0.28 * _hash(i, 11, seed))
        cy = 0.5 + math.sin(a) * (0.05 + 0.22 * _hash(i, 17, seed))
        masses.append((cx, cy, r, _hash(i, 23, seed)))
    rows = []
    for y in range(h):
        row = []
        for x in range(w):
            nx = x / (w - 1)
            ny = y / (h - 1)
            # Сумма масс с искажением расстояния шумом.
            density = 0.0
            for cx, cy, r, rnd in masses:
                dx = nx - cx
                dy = ny - cy
                # анизотропия: masses вытянуты по разным углам
                ang = math.atan2(dy, dx)
                rr = r * (0.75 + 0.5 * _fbm(nx * 4 + rnd, ny * 4 - rnd, octaves=3, seed=seed + int(rnd * 1000)))
                dist = math.hypot(dx, dy) / max(0.001, rr)
                if dist < 1.0:
                    mass = (1.0 - dist) ** 1.6
                    # неровная кромка
                    edge_noise = _fbm(nx * 9 + rnd * 5, ny * 9 - rnd * 7, octaves=4, seed=seed + 7)
                    mass *= 0.75 + 0.25 * edge_noise
                    density += mass
            # общий объёмный шум
            volume = _fbm(nx * 6 + 1.3, ny * 6 - 2.7, octaves=5, seed=seed + 99)
            density = density * (0.65 + 0.35 * volume)
            # дыры и клочья
            holes = _fbm(nx * 13 - 4.0, ny * 13 + 6.0, octaves=4, seed=seed + 200)
            if holes < 0.38:
                density *= 0.35 + holes
            # порог и мягкость
            alpha = clamp((density - 0.22) / 0.55, 0.0, 1.0)
            alpha = alpha * alpha * (3.0 - 2.0 * alpha)
            # цвет: края светлее, внутренность темнее для объёма
            # нижняя часть чуть темнее
            shade = clamp(density, 0.0, 1.0)
            base = 245 - int(95 * shade)
            if ny > 0.62:
                base = int(base * 0.88)
            rr = base - 6
            gg = base
            bb = base + 8
            # тонкие тёмные прожилки внутри
            vein = _fbm(nx * 18 + 3.0, ny * 18 - 1.0, octaves=3, seed=seed + 300)
            if vein > 0.78 and shade > 0.45:
                k = (vein - 0.78) / 0.22
                rr = int(rr * (1.0 - 0.35 * k))
                gg = int(gg * (1.0 - 0.35 * k))
                bb = int(bb * (1.0 - 0.35 * k))
            a = int(clamp(alpha * 235, 0, 245))
            row.append((rr, gg, bb, a))
        rows.append(row)
    return rows, w, h

def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    items = [
        ("nd_cloud.png", cloud_layer()),
        ("nd_tornado_funnel.png", tornado_funnel()),
        ("nd_meteor_core.png", meteor_core()),
        ("nd_meteor_trail.png", meteor_trail()),
        ("nd_meteor_smoke.png", meteor_smoke()),
        ("nd_cyclone_wind.png", cyclone_wind()),
        ("nd_lightning.png", lightning()),
        ("nd_dust.png", dust()),
    ]
    for name, (rows, w, h) in items:
        path = os.path.join(OUT_DIR, name)
        write_png(path, w, h, rows)
        print("written", path, os.path.getsize(path), "bytes")




def cloud_puff(w=64, h=64):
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
            n = _fbm(x * 0.07 + 2.0, y * 0.07 - 4.0, octaves=5, seed=6123)
            # soft cloud: dense center, wispy edges
            dens = (1.0 - r * 0.85) * (0.35 + 0.65 * n)
            dens = clamp(dens, 0.0, 1.0)
            # make edges fade
            edge = clamp(1.0 - r, 0.0, 1.0)
            dens *= 0.5 + 0.5 * edge
            # white-gray cloud
            gray = int(220 + 35 * dens)
            rr = gray - 8
            gg = gray
            bb = gray + 10
            a = int(clamp(dens * 210, 0, 230))
            row.append((rr, gg, bb, a))
        rows.append(row)
    return rows, w, h

if __name__ == "__main__":
    main()
