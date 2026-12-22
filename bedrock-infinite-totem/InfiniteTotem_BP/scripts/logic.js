// ============================================================================
//  INFINITE TOTEM — чистая логика (без обращения к миру, удобно тестировать)
// ============================================================================

import * as C from "./config.js";

export function isVanillaTotemType(typeId) {
  return typeId === C.VANILLA_TOTEM_ID;
}

export function isCustomTotemType(typeId) {
  return typeId === C.CUSTOM_TOTEM_ID;
}

// Бесконечным (не расходуемым) считается только предмет аддона.
export function isInfiniteTotemStack(stack) {
  return (
    !!stack &&
    isCustomTotemType(stack.typeId) &&
    typeof stack.amount === "number" &&
    stack.amount > 0
  );
}

// /kill в Bedrock приходит как selfDestruct, падение в пустоту — как void.
export function isOutOfWorldCause(cause) {
  return cause === "selfDestruct" || cause === "void";
}

// Смертельным считается удар, урон которого не меньше здоровья.
// Поглощение намеренно не учитывается: его остаток в игре не прочитать, и удар,
// который проходит сквозь остаток поглощения, тоже должен отменяться.
// Неизвестный урон или неизвестное здоровье тоже считаются смертельными.
export function isFatalDamage(damage, health) {
  if (typeof damage !== "number" || !Number.isFinite(damage)) return true;
  if (typeof health !== "number" || !Number.isFinite(health)) return true;
  return damage >= health;
}

// --- Счётчик спасений -------------------------------------------------------

// Следующее значение счётчика: к текущему числу прибавляется 1.
// Неизвестное или отрицательное значение считается нулём.
export function incrementSaveCount(value) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    return 1;
  }
  return Math.floor(value) + 1;
}

// Строка lore с числом спасений, например «Спасений: 3».
export function formatSaveLore(count) {
  if (typeof count !== "number" || !Number.isFinite(count) || count < 0) {
    return C.SAVE_LORE_PREFIX + "0";
  }
  return C.SAVE_LORE_PREFIX + String(Math.floor(count));
}

// --- Волна при срабатывании тотема ------------------------------------------

export function distance3D(a, b) {
  if (!a || !b) return Infinity;
  const dx = (typeof a.x === "number" ? a.x : 0) - (typeof b.x === "number" ? b.x : 0);
  const dy = (typeof a.y === "number" ? a.y : 0) - (typeof b.y === "number" ? b.y : 0);
  const dz = (typeof a.z === "number" ? a.z : 0) - (typeof b.z === "number" ? b.z : 0);
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

// Цель попадает под волну, если она не дальше радиуса от игрока.
export function isInWaveRadius(origin, target, radius = C.WAVE_RADIUS) {
  if (typeof radius !== "number" || !Number.isFinite(radius) || radius < 0) {
    return false;
  }
  return distance3D(origin, target) <= radius;
}

// Вектор отброса от игрока наружу: направление от origin к target по X/Z,
// длина равна strength. Если цель стоит точно на игроке, берётся направление +X.
export function knockbackVector(origin, target, strength = C.WAVE_STRENGTH) {
  const s = typeof strength === "number" && Number.isFinite(strength) ? strength : 0;
  const ox = origin && typeof origin.x === "number" ? origin.x : 0;
  const oz = origin && typeof origin.z === "number" ? origin.z : 0;
  const tx = target && typeof target.x === "number" ? target.x : ox;
  const tz = target && typeof target.z === "number" ? target.z : oz;
  const dx = tx - ox;
  const dz = tz - oz;
  const length = Math.sqrt(dx * dx + dz * dz);
  if (length < 1e-6) {
    return { x: s, z: 0 };
  }
  return { x: (dx / length) * s, z: (dz / length) * s };
}

export function dimensionMinY(dimension) {
  try {
    const range = dimension && dimension.heightRange;
    if (range && typeof range.min === "number" && Number.isFinite(range.min)) {
      return range.min;
    }
  } catch (e) {
    // нет доступа к высотам — используем высоту старого мира
  }
  return -64;
}

export function dimensionMaxY(dimension) {
  try {
    const range = dimension && dimension.heightRange;
    if (range && typeof range.max === "number" && Number.isFinite(range.max)) {
      return range.max;
    }
  } catch (e) {
    // нет доступа к высотам — используем верх старых миров
  }
  return 320;
}

export function isBelowWorld(location, dimension) {
  return (
    !!location &&
    typeof location.y === "number" &&
    Number.isFinite(location.y) &&
    location.y < dimensionMinY(dimension)
  );
}

// Ищет верхний твёрдый блок в колонне X/Z и возвращает Y для ног игрока.
// Воздух и жидкости пропускаются. При ошибке доступа к блоку идём ниже.
export function findSurfaceY(dimension, x, z, fallbackY = C.FALLBACK_SURFACE_Y) {
  const bx = Math.floor(x);
  const bz = Math.floor(z);
  const minY = Math.floor(dimensionMinY(dimension));
  const maxY = Math.floor(dimensionMaxY(dimension));

  for (let y = maxY; y >= minY; y--) {
    try {
      const block = dimension.getBlock({ x: bx, y, z: bz });
      if (!block) continue;
      if (block.isAir || block.isLiquid) continue;
      return y + 1;
    } catch (e) {
      // блок вне диапазона или чанк недоступен — пробуем ниже
    }
  }
  return fallbackY;
}
