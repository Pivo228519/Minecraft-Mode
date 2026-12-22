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

export function isTotemType(typeId) {
  return isVanillaTotemType(typeId) || isCustomTotemType(typeId);
}

export function isTotemStack(stack) {
  return (
    !!stack &&
    isTotemType(stack.typeId) &&
    typeof stack.amount === "number" &&
    stack.amount > 0
  );
}

// /kill в Bedrock приходит как selfDestruct, падение в пустоту — как void.
export function isOutOfWorldCause(cause) {
  return cause === "selfDestruct" || cause === "void";
}

export function absorptionAmount(amplifier) {
  if (typeof amplifier !== "number" || !Number.isFinite(amplifier) || amplifier < 0) {
    return 0;
  }
  return Math.floor(amplifier + 1) * C.ABSORPTION_PER_LEVEL;
}

export function isFatalDamage(damage, health, absorptionAmplifier) {
  if (typeof damage !== "number" || !Number.isFinite(damage) || damage <= 0) {
    return false;
  }
  const hp = typeof health === "number" && Number.isFinite(health) ? health : 0;
  return damage >= hp + absorptionAmount(absorptionAmplifier);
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
