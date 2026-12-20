// ============================================================================
//  ORBITAL CANNON — чистая логика без Minecraft API.
//  Эти функции проверяются в tests/run-tests.mjs без запуска игры.
// ============================================================================

import * as C from "./config.js";

const TAU = Math.PI * 2;
const NUMBER_RE = /^[+-]?(?:\d+(?:[.,]\d+)?|\.\d+)$/;

export function normalizeMode(raw) {
  const key = String(raw === undefined || raw === null ? "" : raw)
    .trim()
    .toLowerCase()
    .replace(/ё/g, "е");
  if (!key) return undefined;
  for (const mode of C.MODES) {
    for (const alias of mode.aliases) {
      if (alias.replace(/ё/g, "е") === key) return mode.id;
    }
  }
  return undefined;
}

export function modeById(id) {
  for (const mode of C.MODES) {
    if (mode.id === id) return mode;
  }
  return undefined;
}

// Число из строки или числа. Запятая как разделитель тоже принимается.
// Возвращает undefined, если это не конечное число.
export function parseCoordinate(raw) {
  if (typeof raw === "number") {
    return Number.isFinite(raw) ? raw : undefined;
  }
  if (typeof raw !== "string") return undefined;
  const text = raw.trim().replace(",", ".");
  if (!NUMBER_RE.test(text)) return undefined;
  const value = Number(text);
  return Number.isFinite(value) ? value : undefined;
}

// Проверяет X, Y, Z и возвращает координаты или понятную ошибку.
export function parseCoords(rawX, rawY, rawZ) {
  const x = parseCoordinate(rawX);
  const y = parseCoordinate(rawY);
  const z = parseCoordinate(rawZ);
  if (x === undefined) return { ok: false, error: "X должен быть числом (можно отрицательным)." };
  if (y === undefined) return { ok: false, error: "Y должен быть числом (можно отрицательным)." };
  if (z === undefined) return { ok: false, error: "Z должен быть числом (можно отрицательным)." };
  if (Math.abs(x) > C.MAX_HORIZONTAL) {
    return { ok: false, error: "X вне границ мира (-29999999...29999999)." };
  }
  if (Math.abs(z) > C.MAX_HORIZONTAL) {
    return { ok: false, error: "Z вне границ мира (-29999999...29999999)." };
  }
  if (y < C.MIN_Y || y > C.MAX_Y) {
    return { ok: false, error: "Y должен быть от " + C.MIN_Y + " до " + C.MAX_Y + "." };
  }
  return { ok: true, coords: { x, y, z } };
}

// Разбирает аргументы команды: <режим> <x> <y> <z>.
export function parseFireArgs(parts) {
  const list = Array.isArray(parts) ? parts : [];
  if (list.length < 4) {
    return {
      ok: false,
      error: "Формат: /scriptevent oc fire <режим> <x> <y> <z>. Например: /scriptevent oc fire volley 100 64 -200",
    };
  }
  const mode = normalizeMode(list[0]);
  if (!mode) {
    return {
      ok: false,
      error: "Неизвестный режим «" + list[0] + "». Режимы: volley (залп), super (сверхмощный), carpet (ковёр).",
    };
  }
  const parsed = parseCoords(list[1], list[2], list[3]);
  if (!parsed.ok) return { ok: false, error: parsed.error };
  return { ok: true, mode, coords: parsed.coords };
}

export function formatCoord(value) {
  const rounded = Math.round(value * 100) / 100;
  return String(Object.is(rounded, -0) ? 0 : rounded);
}

export function formatCoords(x, y, z) {
  return "X " + formatCoord(x) + ", Y " + formatCoord(y) + ", Z " + formatCoord(z);
}

// Центр блока, в который попали координаты. floor нужен для отрицательных.
export function blockCenter(coords) {
  const bx = Math.floor(coords.x);
  const by = Math.floor(coords.y);
  const bz = Math.floor(coords.z);
  return { block: { x: bx, y: by, z: bz }, center: { x: bx + 0.5, y: by + 0.5, z: bz + 0.5 } };
}

// «Залп»: точка строго внутри одного блока вокруг центра.
export function volleyLocation(center, rng = Math.random) {
  return {
    x: center.x + (rng() - 0.5) * 0.6,
    y: center.y - 0.4 + rng() * 0.8,
    z: center.z + (rng() - 0.5) * 0.6,
  };
}

// «Ковёр»: равномерное распределение по площади круга.
// r = R * sqrt(random) — иначе ТНТ соберутся в центре.
export function carpetLocation(center, radius = C.CARPET_RADIUS, dropHeight = C.CARPET_DROP_HEIGHT, rng = Math.random) {
  const angle = rng() * TAU;
  const distance = radius * Math.sqrt(rng());
  const x = center.x + Math.cos(angle) * distance;
  const z = center.z + Math.sin(angle) * distance;
  const y = Math.min(center.y + dropHeight + rng() * 1.5, C.MAX_SPAWN_Y);
  return { x, y, z };
}

export function chunkKeyFor(x, z) {
  return Math.floor(x / 16) + "," + Math.floor(z / 16);
}

export function cooldownTicksLeft(nowTick, cooldownUntil) {
  return Math.max(0, cooldownUntil - nowTick);
}

export function cooldownSecondsLeft(nowTick, cooldownUntil) {
  return Math.ceil(cooldownTicksLeft(nowTick, cooldownUntil) / 20);
}

// Сколько обычных ТНТ заменяет один скриптовый взрыв (по объёму сферы).
export function explosionTntEquivalent(radius = C.SUPER_EXPLOSION_RADIUS, tntPower = C.TNT_POWER) {
  return Math.pow(radius / tntPower, 3);
}

export function superTotalEquivalent(explosions = C.SUPER_EXPLOSIONS, radius = C.SUPER_EXPLOSION_RADIUS, tntPower = C.TNT_POWER) {
  return explosions * explosionTntEquivalent(radius, tntPower);
}

// Точка очередного взрыва в режиме «Сверхмощный».
// Взрывы разнесены по диску, чтобы каждый ломал свежие блоки.
export function superExplosionLocation(
  center,
  index = 0,
  total = C.SUPER_EXPLOSIONS,
  craterRadius = C.SUPER_CRATER_RADIUS
) {
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  const angle = index * goldenAngle;
  const safeTotal = total > 0 ? total : 1;
  const radius = craterRadius * Math.sqrt((index + 0.5) / safeTotal);
  return {
    x: center.x + Math.cos(angle) * radius,
    y: center.y,
    z: center.z + Math.sin(angle) * radius,
  };
}
