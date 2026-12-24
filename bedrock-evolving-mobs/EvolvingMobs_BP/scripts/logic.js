// ============================================================================
//  ЭВОЛЮЦИЯ МОБОВ 1.0.0 — ЧИСТАЯ ЛОГИКА (без API Minecraft)
// ----------------------------------------------------------------------------
//  Все функции здесь работают без @minecraft/server: их проверяют тесты на
//  заглушках. main.js вызывает их и добавляет работу с миром.
// ============================================================================

import {
  LEVEL_THRESHOLDS,
  MAX_WORLD_LEVEL,
  BREAKABLE_BLOCKS,
  RANK_NAMES,
  RANK_NAME_COLORS,
} from "./config.js";

export const MAX_RANK = 3;

// Уровень мира -> базовый ранг мобов. Уровень 0 не трогает ванильных мобов.
export const WORLD_RANK_BY_LEVEL = [0, 1, 2, 2, 3];

export function toNumber(value, fallback = 0) {
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) ? number : fallback;
}

export function clamp(value, min, max) {
  const number = toNumber(value, min);
  if (number < min) return min;
  if (number > max) return max;
  return number;
}

export function distance(a, b) {
  if (!a || !b) return Number.POSITIVE_INFINITY;
  const dx = toNumber(a.x) - toNumber(b.x);
  const dy = toNumber(a.y) - toNumber(b.y);
  const dz = toNumber(a.z) - toNumber(b.z);
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

export function horizontalDistance(a, b) {
  if (!a || !b) return Number.POSITIVE_INFINITY;
  const dx = toNumber(a.x) - toNumber(b.x);
  const dz = toNumber(a.z) - toNumber(b.z);
  return Math.sqrt(dx * dx + dz * dz);
}

// Направление по горизонтали от a к b единичной длины.
export function directionToward(from, to) {
  if (!from || !to) return { x: 0, z: 0 };
  const dx = toNumber(to.x) - toNumber(from.x);
  const dz = toNumber(to.z) - toNumber(from.z);
  const length = Math.sqrt(dx * dx + dz * dz);
  if (length < 1e-6) return { x: 0, z: 0 };
  return { x: dx / length, z: dz / length };
}

// ============================================================================
//  Шкала эволюции мира
// ============================================================================

export function normalizePoints(value) {
  const number = toNumber(value, 0);
  if (number <= 0) return 0;
  return Math.floor(number);
}

export function levelForPoints(points, thresholds = LEVEL_THRESHOLDS) {
  const value = normalizePoints(points);
  let level = 0;
  for (let i = 1; i < thresholds.length; i++) {
    if (value >= thresholds[i]) level = i;
  }
  return clamp(level, 0, thresholds.length - 1);
}

export function pointsForNextLevel(level, thresholds = LEVEL_THRESHOLDS) {
  const next = clamp(Math.floor(toNumber(level)) + 1, 0, thresholds.length - 1);
  if (next <= level) return undefined;
  return thresholds[next];
}

// Сколько очков даёт прошедшее время. Остаток тиков возвращается, чтобы
// дробные очки не терялись.
export function timePoints(elapsedTicks, ticksPerPoint) {
  const ticks = Math.max(0, Math.floor(toNumber(elapsedTicks)));
  const perPoint = Math.max(1, Math.floor(toNumber(ticksPerPoint, 1)));
  if (ticks < perPoint) return { points: 0, rest: ticks };
  const points = Math.floor(ticks / perPoint);
  return { points, rest: ticks - points * perPoint };
}

// Ночь в Bedrock: время от 13000 до 23000 тиков.
export function isNight(timeOfDay) {
  const time = toNumber(timeOfDay, 0) % 24000;
  return time >= 13000 && time < 23000;
}

export function isCooldownOver(lastTick, now, cooldown) {
  if (typeof lastTick !== "number" || !Number.isFinite(lastTick)) return true;
  return toNumber(now) - lastTick >= Math.max(0, toNumber(cooldown));
}

// ============================================================================
//  Ранги мобов
// ============================================================================

export function worldRankForLevel(level) {
  const index = clamp(Math.floor(toNumber(level)), 0, MAX_WORLD_LEVEL);
  return WORLD_RANK_BY_LEVEL[index];
}

export function hashString(text) {
  const value = String(text === undefined || text === null ? "" : text);
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

// Ранг моба зависит от уровня мира и постоянен для конкретного моба: у части
// мобов ранг на 1 выше базового, чтобы толпа была не однородной.
export function rankForEntity(worldLevel, entityId) {
  const base = worldRankForLevel(worldLevel);
  if (base <= 0) return 0;
  const bonus = hashString(entityId) % 5 === 0 ? 1 : 0;
  return clamp(base + bonus, 0, MAX_RANK);
}

export function readRank(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) return undefined;
  return clamp(Math.floor(value), 0, MAX_RANK);
}

export function rankLabel(rank) {
  return "Р" + clamp(Math.floor(toNumber(rank)), 0, MAX_RANK);
}

export function mobDisplayName(typeId, rank) {
  const base = RANK_NAMES[typeId] || "Моб";
  return base + " " + rankLabel(rank);
}

export function rankedNameTag(typeId, rank, army = false) {
  const level = clamp(Math.floor(toNumber(rank)), 0, MAX_RANK);
  const color = RANK_NAME_COLORS[level];
  const base = RANK_NAMES[typeId] || "Моб";
  if (army) return "§4Армия ночи §8· " + base + " " + color + "[" + rankLabel(level) + "]";
  return color + base + " §8[" + rankLabel(level) + "]";
}

// ============================================================================
//  Скелеты: упреждение
// ============================================================================

// Точка прицела: цель движется со скоростью velocity, стрела летит со
// скоростью speed. Время полёта уточняется три раза, затем добавляется
// поправка на падение стрелы.
export function leadPoint(shooter, target, velocity, speed, gravity = 0) {
  if (!shooter || !target) return target ? { ...target } : { x: 0, y: 0, z: 0 };
  const arrowSpeed = toNumber(speed, 0);
  const aim = {
    x: toNumber(target.x),
    y: toNumber(target.y),
    z: toNumber(target.z),
  };
  if (arrowSpeed <= 0) return aim;
  const vx = toNumber(velocity && velocity.x, 0);
  const vy = toNumber(velocity && velocity.y, 0);
  const vz = toNumber(velocity && velocity.z, 0);
  let time = distance(shooter, target) / arrowSpeed;
  for (let i = 0; i < 3; i++) {
    const predicted = { x: aim.x + vx * time, y: aim.y + vy * time, z: aim.z + vz * time };
    time = distance(shooter, predicted) / arrowSpeed;
    if (!Number.isFinite(time) || time < 0) {
      time = 0;
      break;
    }
  }
  const drop = 0.5 * toNumber(gravity, 0) * time * time;
  return {
    x: aim.x + vx * time,
    y: aim.y + vy * time + drop,
    z: aim.z + vz * time,
  };
}

// Вектор скорости стрелы: от точки выстрела к точке прицела.
export function aimVelocity(from, aim, speed) {
  const arrowSpeed = toNumber(speed, 0);
  if (!from || !aim || arrowSpeed <= 0) return { x: 0, y: 0, z: 0 };
  const dx = toNumber(aim.x) - toNumber(from.x);
  const dy = toNumber(aim.y) - toNumber(from.y);
  const dz = toNumber(aim.z) - toNumber(from.z);
  const length = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (length < 1e-6) return { x: 0, y: 0, z: 0 };
  return {
    x: (dx / length) * arrowSpeed,
    y: (dy / length) * arrowSpeed,
    z: (dz / length) * arrowSpeed,
  };
}

// ============================================================================
//  Криперы: цепная реакция
// ============================================================================

// Соседи для цепной реакции: в радиусе, не сам источник, ранг не ниже
// minRank, не дальше maxTargets штук и по возрастанию расстояния.
export function chainTargets(origin, candidates, radius, maxTargets, minRank = 1) {
  const limit = Math.max(0, Math.floor(toNumber(maxTargets)));
  if (!origin || !Array.isArray(candidates) || limit === 0) return [];
  const found = [];
  for (const candidate of candidates) {
    if (!candidate || !candidate.location) continue;
    if (origin.id !== undefined && candidate.id === origin.id) continue;
    if (clamp(Math.floor(toNumber(candidate.rank, 0)), 0, MAX_RANK) < minRank) continue;
    const dist = distance(origin.location, candidate.location);
    if (!Number.isFinite(dist) || dist > toNumber(radius)) continue;
    found.push({ ...candidate, distance: dist });
  }
  found.sort((a, b) => a.distance - b.distance || String(a.id).localeCompare(String(b.id)));
  return found.slice(0, limit);
}

// ============================================================================
//  Зомби: преграды
// ============================================================================

const BREAKABLE_SET = new Set(BREAKABLE_BLOCKS);

export function isBreakableBlock(typeId) {
  return BREAKABLE_SET.has(String(typeId || ""));
}

// ============================================================================
//  Ночная армия
// ============================================================================

// Точка появления моба на окружности вокруг игрока: angle в радианах.
export function formationPoint(center, angle, distanceAway) {
  const radius = toNumber(distanceAway, 0);
  return {
    x: toNumber(center && center.x) + Math.cos(toNumber(angle, 0)) * radius,
    y: toNumber(center && center.y),
    z: toNumber(center && center.z) + Math.sin(toNumber(angle, 0)) * radius,
  };
}

export function armyReady(level, night, lastTick, now, cooldown, minLevel) {
  if (clamp(Math.floor(toNumber(level)), 0, MAX_WORLD_LEVEL) < toNumber(minLevel, 99)) {
    return false;
  }
  if (!night) return false;
  return isCooldownOver(lastTick, now, cooldown);
}

// ============================================================================
//  Тексты для игрока
// ============================================================================

export function evolutionLore(level, points, thresholds = LEVEL_THRESHOLDS) {
  const safeLevel = clamp(Math.floor(toNumber(level)), 0, thresholds.length - 1);
  const safePoints = normalizePoints(points);
  const next = pointsForNextLevel(safeLevel, thresholds);
  const rank = worldRankForLevel(safeLevel);
  const lines = [
    "§2Уровень мира: §f" + safeLevel + " §7из " + (thresholds.length - 1),
    "§2Очки эволюции: §f" + safePoints + (next === undefined ? " §7(максимум)" : " §7из " + next),
    "§2Ранг мобов: §f" + rank + " §7из " + MAX_RANK,
    "§8ПКМ — показать состояние в чате",
  ];
  return lines;
}

export function evolutionStatusText(level, points, thresholds = LEVEL_THRESHOLDS) {
  const safeLevel = clamp(Math.floor(toNumber(level)), 0, thresholds.length - 1);
  const safePoints = normalizePoints(points);
  const next = pointsForNextLevel(safeLevel, thresholds);
  const rank = worldRankForLevel(safeLevel);
  const progress =
    next === undefined
      ? "прогресс максимальный"
      : "до следующего уровня " + Math.max(0, next - safePoints) + " очков";
  return (
    "Уровень мира " +
    safeLevel +
    " из " +
    (thresholds.length - 1) +
    ", очки " +
    safePoints +
    " (" +
    progress +
    "), ранг мобов " +
    rank +
    " из " +
    MAX_RANK +
    "."
  );
}

export function levelUpText(oldLevel, newLevel) {
  return (
    "Уровень мира повысился: " +
    oldLevel +
    " → " +
    newLevel +
    ". Мобы стали умнее и опаснее."
  );
}
