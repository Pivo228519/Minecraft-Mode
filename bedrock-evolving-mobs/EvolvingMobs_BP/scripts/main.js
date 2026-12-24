// ============================================================================
//  ЭВОЛЮЦИЯ МОБОВ 1.0.0 — главный скрипт (Minecraft Bedrock Script API)
// ----------------------------------------------------------------------------
//  Модуль: @minecraft/server 2.12.0 (стабильный, без Beta APIs и без
//  экспериментальных настроек мира).
//
//  Что делает:
//  • шкала эволюции мира: 5 уровней (0..4), очки копятся по времени игры,
//    за убийства враждебных мобов игроком и за каждую ночь; очки и уровень
//    хранятся в динамических свойствах мира и сохраняются между перезапусками;
//    при повышении уровня всем игрокам приходит одно сообщение в чат;
//  • у каждого моба есть ранг 0..3, он зависит от уровня мира и постоянен для
//    моба (хранится на мобе). Ранг виден в имени над мобом, начиная с ранга 1.
//    Уровень 0 не трогает ванильных мобов вообще: ни имён, ни эффектов;
//  • зомби (зомби, кадавр, утопленник): ранг 1+ ломает двери, люки, калитки,
//    заборы и доски на пути к игроку и прыгает на ступеньку; ранг 3 ускоряется
//    и ставит блок под себя, чтобы перебраться через стену или ров;
//  • скелеты (скелет, зимогор, болотник): ранг 1+ стреляют с упреждением по
//    движущейся цели и отступают, если игрок ближе 6 блоков; ранг 3 стреляет
//    чаще;
//  • криперы: ранг 2+ подкрадываются быстрее; на ранге 1+ взрыв подрывает
//    соседних криперов с задержкой (цепная реакция, не глубже 3 шагов);
//  • пауки: ранг 1+ быстрее, ранг 2+ прыгают на игрока, ранг 3 ставит паутину
//    рядом с целью;
//  • на уровне мира 4 ночью возле игрока собирается ночная армия из разных
//    мобов: все появляются с одной стороны и идут к игроку одним направлением;
//  • предмет «Эволюция» (evolving_mobs:evolution): ПКМ показывает состояние
//    эволюции в чате, в описании предмета видны уровень мира и очки;
//  • команды через scriptevent: /scriptevent evolving_mobs:status,
//    /scriptevent evolving_mobs:set_level <0..4>, /scriptevent evolving_mobs:help.
//
//  Нагрузка: главный цикл — раз в секунду, вокруг игроков и не больше
//  MAX_MOBS_PER_SCAN мобов за проход, у каждого действия свой кулдаун.
//  Все ошибки ловятся и пишутся в консоль, чтобы аддон не ломал мир.
// ============================================================================

import { world, system } from "@minecraft/server";
import * as C from "./config.js";
import * as L from "./logic.js";

// ============================================================================
//  Состояние
// ============================================================================

const S = {
  loaded: false,
  points: 0,
  level: 0,
  partial: 0, // накопленные тики до следующего очка
  lastNightDay: undefined,
  dirty: false,
};

const mobRanks = new Map(); // id моба -> ранг
const lastAction = new Map(); // "id:действие" -> тик последнего действия
const bridgeUse = new Map(); // id моба -> { count, since }
const chainDepth = new Map(); // id крипера -> глубина цепной реакции
const chainScheduled = new Set(); // криперы, которые уже ждут взрыва
const armyMembers = new Map(); // id моба -> { entity, playerId, until, lastSteer }
const armyNextAt = new Map(); // id игрока -> тик следующей армии
const armyDay = new Map(); // id игрока -> день последней армии
const greeted = new Set();
const startupErrors = [];
const warned = new Set();

// ============================================================================
//  Служебное
// ============================================================================

function errorText(error) {
  return error && error.message ? error.message : String(error);
}

function logConsole(text) {
  try {
    console.warn("[EvolvingMobs] " + text);
  } catch (e) {
    // консоль недоступна — не мешаем работе
  }
}

// Предупреждение в консоль один раз на вид ошибки: без спама.
function warnOnce(context, error) {
  const text = context + ": " + errorText(error);
  if (warned.has(text)) return;
  warned.add(text);
  logConsole("Предупреждение — " + text);
}

function subscribeSafe(label, register) {
  try {
    register();
  } catch (e) {
    const detail = errorText(e);
    startupErrors.push(label + ": " + detail);
    logConsole("Ошибка подписки на " + label + ": " + detail);
  }
}

function isValid(entity) {
  try {
    if (!entity) return false;
    if (entity.isValid === false) return false;
    if (typeof entity.isValid === "function" && !entity.isValid()) return false;
    return true;
  } catch (e) {
    return false;
  }
}

function getPlayers() {
  let players = [];
  try {
    players = world.getAllPlayers() || [];
  } catch (e) {
    return [];
  }
  const list = [];
  for (const player of players) {
    if (!isValid(player)) continue;
    if (player.typeId !== "minecraft:player") continue;
    list.push(player);
    if (list.length >= C.MAX_PLAYERS_PER_TICK) break;
  }
  return list;
}

function getDimensionOf(entity) {
  try {
    return entity && entity.dimension ? entity.dimension : undefined;
  } catch (e) {
    return undefined;
  }
}

function getBlock(dimension, location) {
  try {
    return dimension.getBlock(location);
  } catch (e) {
    return undefined;
  }
}

function isAirBlock(block) {
  if (!block) return false;
  if (typeof block.isAir === "boolean") return block.isAir;
  return block.typeId === "minecraft:air" || block.typeId === "minecraft:cave_air";
}

function isLiquidBlock(block) {
  if (!block) return false;
  if (typeof block.isLiquid === "boolean") return block.isLiquid;
  const id = String(block.typeId || "");
  return id.includes("water") || id.includes("lava");
}

function playSoundAt(dimension, id, location, volume, pitch) {
  try {
    if (dimension && typeof dimension.playSound === "function") {
      dimension.playSound(id, location, { volume, pitch });
    }
  } catch (e) {
    // звук недоступен — не критично
  }
}

function sendToAll(text) {
  const players = getPlayers();
  if (players.length === 0) {
    try {
      world.sendMessage(text);
    } catch (e) {
      // мир ещё не готов
    }
    return;
  }
  for (const player of players) {
    try {
      player.sendMessage(text);
    } catch (e) {
      // игрок уже вышел
    }
  }
}

// ============================================================================
//  Шкала эволюции мира
// ============================================================================

function clampLevel(value) {
  const number = Math.floor(L.toNumber(value, 0));
  if (number < 0) return 0;
  if (number > C.MAX_WORLD_LEVEL) return C.MAX_WORLD_LEVEL;
  return number;
}

function readWorldNumber(key) {
  try {
    const value = world.getDynamicProperty(key);
    return typeof value === "number" && Number.isFinite(value) ? value : undefined;
  } catch (e) {
    warnOnce("чтение свойства мира " + key, e);
    return undefined;
  }
}

function writeWorldValue(key, value) {
  try {
    world.setDynamicProperty(key, value);
    return true;
  } catch (e) {
    warnOnce("запись свойства мира " + key, e);
    return false;
  }
}

function loadProgress() {
  if (S.loaded) return;
  S.loaded = true;
  const points = L.normalizePoints(readWorldNumber(C.PROGRESS_PROPERTY));
  const computed = L.levelForPoints(points);
  const savedLevel = readWorldNumber(C.LEVEL_PROPERTY);
  const night = readWorldNumber(C.LAST_NIGHT_PROPERTY);
  S.points = points;
  S.level = computed;
  S.lastNightDay = typeof night === "number" ? Math.floor(night) : undefined;
  if (typeof savedLevel !== "number" || Math.floor(savedLevel) !== computed) {
    saveProgress();
  }
  logConsole(
    "Эволюция загружена: уровень " +
      S.level +
      ", очки " +
      S.points +
      " (API @" +
      C.API_VERSION +
      ")"
  );
}

function saveProgress() {
  writeWorldValue(C.PROGRESS_PROPERTY, S.points);
  writeWorldValue(C.LEVEL_PROPERTY, S.level);
  if (typeof S.lastNightDay === "number") {
    writeWorldValue(C.LAST_NIGHT_PROPERTY, S.lastNightDay);
  }
  S.dirty = false;
}

function addPoints(amount) {
  const value = Math.floor(L.toNumber(amount, 0));
  if (value <= 0) return;
  S.points = L.normalizePoints(S.points + value);
  saveProgress();
}

// Уровень пересчитывается по очкам; при повышении — одно сообщение в чат.
function checkLevelUp(players) {
  const computed = L.levelForPoints(S.points);
  if (computed === S.level) return;
  const oldLevel = S.level;
  S.level = computed;
  saveProgress();
  if (computed > oldLevel) {
    sendToAll(C.CHAT_PREFIX + L.levelUpText(oldLevel, computed));
    logConsole("Уровень мира " + oldLevel + " -> " + computed + " (очки " + S.points + ")");
  }
  refreshEvolutionItems(players);
}

function refreshEvolutionItems(players) {
  const list = players || getPlayers();
  for (const player of list) {
    try {
      const inventory = player.getComponent("minecraft:inventory");
      const container = inventory && inventory.container;
      if (!container) continue;
      for (let slot = 0; slot < container.size; slot++) {
        const item = container.getItem(slot);
        if (!item || item.typeId !== C.ITEM_ID) continue;
        try {
          item.setLore(L.evolutionLore(S.level, S.points));
          container.setItem(slot, item);
        } catch (e) {
          warnOnce("обновление описания предмета «Эволюция»", e);
        }
      }
    } catch (e) {
      warnOnce("поиск предмета «Эволюция» в инвентаре", e);
    }
  }
}

function writeEvolutionHand(player, stack) {
  try {
    const inventory = player.getComponent("minecraft:inventory");
    const container = inventory && inventory.container;
    if (!container) return;
    const selected = typeof player.selectedSlotIndex === "number" ? player.selectedSlotIndex : 0;
    const current = container.getItem(selected);
    if (current && current.typeId === C.ITEM_ID) {
      container.setItem(selected, stack);
      return;
    }
    for (let slot = 0; slot < container.size; slot++) {
      const item = container.getItem(slot);
      if (item && item.typeId === C.ITEM_ID) {
        container.setItem(slot, stack);
        return;
      }
    }
  } catch (e) {
    warnOnce("запись предмета «Эволюция»", e);
  }
}

// ============================================================================
//  Ранги мобов
// ============================================================================

function rankOf(entity) {
  const id = entity && entity.id;
  if (id === undefined || id === null) return 0;
  const cached = mobRanks.get(id);
  if (cached !== undefined) return cached;
  let rank;
  try {
    rank = L.readRank(entity.getDynamicProperty(C.RANK_PROPERTY));
  } catch (e) {
    rank = undefined;
  }
  if (rank === undefined) {
    rank = L.rankForEntity(S.level, id);
    try {
      entity.setDynamicProperty(C.RANK_PROPERTY, rank);
    } catch (e) {
      warnOnce("запись ранга моба", e);
    }
  }
  mobRanks.set(id, rank);
  applyRankVisual(entity, rank);
  return rank;
}

// Имя с рангом над мобом. На ранге 0 имени нет — ванильный моб.
function applyRankVisual(entity, rank) {
  if (!entity || rank <= 0) return;
  try {
    const id = entity.id;
    if (armyMembers.has(id)) return; // имя ночной армии не перезаписываем
    const tag = L.rankedNameTag(entity.typeId, rank);
    if (entity.nameTag !== tag) entity.nameTag = tag;
  } catch (e) {
    warnOnce("установка имени моба", e);
  }
}

function cleanupMob(id) {
  mobRanks.delete(id);
  bridgeUse.delete(id);
  chainDepth.delete(id);
  chainScheduled.delete(id);
  armyMembers.delete(id);
  for (const key of lastAction.keys()) {
    if (key.startsWith(id + ":")) lastAction.delete(key);
  }
}

function actionReady(id, action, now, cooldown) {
  const key = id + ":" + action;
  const last = lastAction.get(key);
  if (!L.isCooldownOver(last, now, cooldown)) return false;
  lastAction.set(key, now);
  return true;
}

function ensureSpeed(entity, amplifier, duration) {
  try {
    entity.addEffect("speed", duration, { amplifier, showParticles: false });
  } catch (e) {
    warnOnce("эффект скорости моба", e);
  }
}

// ============================================================================
//  Зомби: преграды, ступеньки, блок под собой
// ============================================================================

function breakObstacle(entity, player) {
  const dimension = getDimensionOf(entity);
  if (!dimension) return false;
  const location = entity.location;
  const dir = L.directionToward(location, player.location);
  if (dir.x === 0 && dir.z === 0) return false;
  const reach = C.ZOMBIE_REACH;
  for (const forward of [reach, reach + 1]) {
    for (const dy of [0, 1]) {
      const position = {
        x: Math.floor(location.x + dir.x * forward),
        y: Math.floor(location.y + dy),
        z: Math.floor(location.z + dir.z * forward),
      };
      const block = getBlock(dimension, position);
      if (!block || !L.isBreakableBlock(block.typeId)) continue;
      const brokenId = block.typeId;
      try {
        block.setType("minecraft:air");
      } catch (e) {
        warnOnce("зомби ломает преграду", e);
        return false;
      }
      playSoundAt(
        dimension,
        "random.break",
        { x: position.x + 0.5, y: position.y + 0.5, z: position.z + 0.5 },
        0.8,
        1.0
      );
      logConsole("Зомби сломал " + brokenId + " на пути к игроку");
      return true;
    }
  }
  return false;
}

function stepUp(entity, player) {
  const dimension = getDimensionOf(entity);
  if (!dimension) return false;
  const location = entity.location;
  const dir = L.directionToward(location, player.location);
  if (dir.x === 0 && dir.z === 0) return false;
  const ahead = getBlock(dimension, {
    x: Math.floor(location.x + dir.x),
    y: Math.floor(location.y + 0.1),
    z: Math.floor(location.z + dir.z),
  });
  const above = getBlock(dimension, {
    x: Math.floor(location.x + dir.x),
    y: Math.floor(location.y + 1.1),
    z: Math.floor(location.z + dir.z),
  });
  if (!ahead || isAirBlock(ahead) || isLiquidBlock(ahead)) return false;
  if (above && !isAirBlock(above)) return false;
  try {
    entity.applyImpulse({ x: dir.x * 0.12, y: 0.42, z: dir.z * 0.12 });
  } catch (e) {
    warnOnce("зомби прыгает на ступеньку", e);
    return false;
  }
  return true;
}

function placeBridge(entity, player, now) {
  const dimension = getDimensionOf(entity);
  if (!dimension) return false;
  if (L.horizontalDistance(entity.location, player.location) > C.SCAN_RADIUS) return false;
  const location = entity.location;
  const below = getBlock(dimension, {
    x: Math.floor(location.x),
    y: Math.floor(location.y) - 1,
    z: Math.floor(location.z),
  });
  if (!below) return false;
  if (!isAirBlock(below) && !isLiquidBlock(below)) return false;
  const id = entity.id;
  const record = bridgeUse.get(id) || { count: 0, since: now };
  if (!L.isCooldownOver(record.since, now, C.ZOMBIE_BRIDGE_WINDOW)) {
    if (record.count >= C.ZOMBIE_BRIDGE_LIMIT) return false;
  } else {
    record.count = 0;
    record.since = now;
  }
  try {
    below.setType(C.ZOMBIE_BRIDGE_BLOCK);
  } catch (e) {
    warnOnce("зомби ставит блок под собой", e);
    return false;
  }
  record.count++;
  bridgeUse.set(id, record);
  return true;
}

function handleZombie(entity, player, rank, now) {
  const id = entity.id;
  if (rank >= 1) {
    if (actionReady(id, "break", now, C.ZOMBIE_BREAK_COOLDOWN)) {
      breakObstacle(entity, player);
    }
    if (actionReady(id, "step", now, C.ZOMBIE_STEP_COOLDOWN)) {
      stepUp(entity, player);
    }
  }
  if (rank >= 3) {
    if (actionReady(id, "speed", now, C.SPIDER_SPEED_REFRESH_TICKS)) {
      ensureSpeed(entity, 1, C.SPIDER_SPEED_DURATION);
    }
    if (actionReady(id, "bridge", now, C.ZOMBIE_BRIDGE_COOLDOWN)) {
      placeBridge(entity, player, now);
    }
  }
}

// ============================================================================
//  Скелеты: дистанция и упреждение
// ============================================================================

function shootArrow(entity, player) {
  const dimension = getDimensionOf(entity);
  if (!dimension) return false;
  const origin = {
    x: entity.location.x,
    y: entity.location.y + 1.3,
    z: entity.location.z,
  };
  let velocity = { x: 0, y: 0, z: 0 };
  try {
    const read = player.getVelocity();
    if (read) velocity = read;
  } catch (e) {
    // скорость цели недоступна — стреляем в текущую точку
  }
  const aim = L.leadPoint(
    origin,
    player.location,
    velocity,
    C.SKELETON_ARROW_SPEED,
    C.SKELETON_ARROW_GRAVITY
  );
  const shot = L.aimVelocity(origin, aim, C.SKELETON_ARROW_SPEED);
  try {
    const arrow = dimension.spawnEntity(C.SKELETON_ARROW_ID, origin);
    try {
      arrow.applyImpulse(shot);
    } catch (e) {
      warnOnce("скелет: импульс стрелы", e);
    }
    playSoundAt(dimension, "random.bow", origin, 0.7, 1.0);
    return true;
  } catch (e) {
    warnOnce("скелет стреляет", e);
    return false;
  }
}

function handleSkeleton(entity, player, rank, now) {
  const id = entity.id;
  const dist = L.horizontalDistance(entity.location, player.location);
  if (
    dist < C.SKELETON_KEEP_DISTANCE &&
    actionReady(id, "retreat", now, C.SKELETON_RETREAT_COOLDOWN)
  ) {
    const away = L.directionToward(player.location, entity.location);
    try {
      entity.applyKnockback({ x: away.x * 0.7, z: away.z * 0.7 }, 0.1);
    } catch (e) {
      warnOnce("скелет отступает", e);
    }
  }
  const cooldown = C.SKELETON_SHOOT_COOLDOWN[rank] || 0;
  if (cooldown <= 0) return;
  if (dist < C.SKELETON_MIN_RANGE || dist > C.SKELETON_MAX_RANGE) return;
  if (!actionReady(id, "shoot", now, cooldown)) return;
  shootArrow(entity, player);
}

// ============================================================================
//  Криперы: быстрый подход и цепная реакция
// ============================================================================

function scheduleChainExplosion(entity, depth, delay) {
  const id = entity.id;
  chainScheduled.add(id);
  try {
    system.runTimeout(() => {
      chainScheduled.delete(id);
      try {
        if (!isValid(entity)) return;
        chainDepth.set(id, depth);
        const dimension = getDimensionOf(entity);
        if (!dimension) return;
        const location = entity.location;
        try {
          dimension.createExplosion(location, C.CREEPER_CHAIN_EXPLOSION_RADIUS, {
            breaksBlocks: true,
            causesFire: false,
          });
        } catch (e) {
          warnOnce("цепной взрыв крипера", e);
        }
        if (isValid(entity)) {
          try {
            entity.kill();
          } catch (e) {
            warnOnce("удаление крипера после цепного взрыва", e);
          }
        }
      } catch (e) {
        warnOnce("цепная реакция: шаг", e);
      }
    }, delay);
  } catch (e) {
    chainScheduled.delete(id);
    warnOnce("цепная реакция: таймер", e);
  }
}

function startChainReaction(deadEntity, depth) {
  const dimension = getDimensionOf(deadEntity);
  if (!dimension) return;
  let nearby = [];
  try {
    nearby = dimension.getEntities({
      location: deadEntity.location,
      maxDistance: C.CREEPER_CHAIN_RADIUS,
      types: C.CREEPER_TYPES,
    }) || [];
  } catch (e) {
    warnOnce("цепная реакция: поиск криперов", e);
    return;
  }
  const candidates = [];
  for (const creeper of nearby) {
    if (!isValid(creeper)) continue;
    if (chainScheduled.has(creeper.id)) continue;
    candidates.push({
      id: creeper.id,
      location: creeper.location,
      rank: rankOf(creeper),
      entity: creeper,
    });
  }
  const targets = L.chainTargets(
    { id: deadEntity.id, location: deadEntity.location },
    candidates,
    C.CREEPER_CHAIN_RADIUS,
    C.CREEPER_CHAIN_MAX_TARGETS,
    1
  );
  if (targets.length === 0) return;
  logConsole("Цепная реакция: глубина " + depth + ", криперов " + targets.length);
  targets.forEach((target, index) => {
    scheduleChainExplosion(target.entity, depth, C.CREEPER_CHAIN_DELAY + index * 5);
  });
}

function handleCreeper(entity, player, rank, now) {
  if (rank < 2) return;
  const dist = L.horizontalDistance(entity.location, player.location);
  if (dist <= 3 || dist > 16) return;
  if (!actionReady(entity.id, "approach", now, C.CREEPER_APPROACH_COOLDOWN)) return;
  const dir = L.directionToward(entity.location, player.location);
  try {
    entity.applyKnockback({ x: dir.x * 0.45, z: dir.z * 0.45 }, 0.05);
  } catch (e) {
    warnOnce("крипер подкрадывается", e);
  }
}

// ============================================================================
//  Пауки: скорость, прыжок, паутина
// ============================================================================

function placeWeb(entity, player) {
  const dimension = getDimensionOf(entity);
  if (!dimension) return false;
  const playerLocation = player.location;
  const offset = L.directionToward(playerLocation, entity.location);
  const position = {
    x: Math.floor(playerLocation.x + offset.x),
    y: Math.floor(playerLocation.y),
    z: Math.floor(playerLocation.z + offset.z),
  };
  const target = getBlock(dimension, position);
  if (!target || !isAirBlock(target)) return false;
  const floor = getBlock(dimension, { x: position.x, y: position.y - 1, z: position.z });
  if (!floor || isAirBlock(floor) || isLiquidBlock(floor)) return false;
  try {
    target.setType(C.SPIDER_WEB_BLOCK);
  } catch (e) {
    warnOnce("паук ставит паутину", e);
    return false;
  }
  playSoundAt(dimension, "mob.spider.say", position, 0.6, 1.2);
  return true;
}

function handleSpider(entity, player, rank, now) {
  const id = entity.id;
  if (rank >= 1 && actionReady(id, "speed", now, C.SPIDER_SPEED_REFRESH_TICKS)) {
    ensureSpeed(entity, 1, C.SPIDER_SPEED_DURATION);
  }
  const dist = L.distance(entity.location, player.location);
  if (rank >= 2 && dist >= 3 && dist <= 8 && actionReady(id, "leap", now, C.SPIDER_LEAP_COOLDOWN)) {
    const dir = L.directionToward(entity.location, player.location);
    try {
      entity.applyImpulse({ x: dir.x * 0.45, y: 0.42, z: dir.z * 0.45 });
    } catch (e) {
      warnOnce("паук прыгает", e);
    }
  }
  if (rank >= 3 && dist <= C.SPIDER_WEB_RANGE && actionReady(id, "web", now, C.SPIDER_WEB_COOLDOWN)) {
    placeWeb(entity, player);
  }
}

// ============================================================================
//  Скан мобов вокруг игроков
// ============================================================================

function handleMob(entity, player, now) {
  if (!isValid(entity)) {
    if (entity && entity.id !== undefined) cleanupMob(entity.id);
    return;
  }
  const typeId = entity.typeId;
  if (!C.HANDLED_TYPES.includes(typeId)) return;
  const rank = rankOf(entity);
  if (rank <= 0) return; // нулевой ранг — ванильное поведение
  const dist = L.distance(entity.location, player.location);
  if (!Number.isFinite(dist) || dist > C.SCAN_RADIUS) return;
  if (C.ZOMBIE_TYPES.includes(typeId)) {
    handleZombie(entity, player, rank, now);
  } else if (C.SKELETON_TYPES.includes(typeId)) {
    handleSkeleton(entity, player, rank, now);
  } else if (C.CREEPER_TYPES.includes(typeId)) {
    handleCreeper(entity, player, rank, now);
  } else if (C.SPIDER_TYPES.includes(typeId)) {
    handleSpider(entity, player, rank, now);
  }
}

function scanMobs(players, now) {
  let processed = 0;
  const seen = new Set();
  for (const player of players) {
    if (processed >= C.MAX_MOBS_PER_SCAN) break;
    const dimension = getDimensionOf(player);
    if (!dimension) continue;
    let entities = [];
    try {
      entities = dimension.getEntities({
        location: player.location,
        maxDistance: C.SCAN_RADIUS,
        types: C.HANDLED_TYPES,
      }) || [];
    } catch (e) {
      warnOnce("поиск мобов рядом с игроком", e);
      continue;
    }
    for (const entity of entities) {
      if (processed >= C.MAX_MOBS_PER_SCAN) break;
      let key;
      try {
        key = entity.id;
      } catch (e) {
        continue;
      }
      if (key !== undefined && seen.has(key)) continue;
      if (key !== undefined) seen.add(key);
      processed++;
      try {
        handleMob(entity, player, now);
      } catch (e) {
        warnOnce("поведение моба " + (entity && entity.typeId), e);
      }
    }
  }
}

// ============================================================================
//  Ночная армия
// ============================================================================

function spawnArmyFor(player, day, now) {
  const dimension = getDimensionOf(player);
  if (!dimension) return;
  const seed = L.hashString(String(day) + "|" + String(player.id));
  const angle = ((seed % 360) * Math.PI) / 180;
  let spawned = 0;
  for (let i = 0; i < C.ARMY_SIZE; i++) {
    const typeId = C.ARMY_TYPES[i % C.ARMY_TYPES.length];
    const point = L.formationPoint(
      player.location,
      angle + (i - (C.ARMY_SIZE - 1) / 2) * 0.1,
      C.ARMY_SPAWN_DISTANCE + i
    );
    let entity;
    try {
      entity = dimension.spawnEntity(typeId, point);
    } catch (e) {
      warnOnce("ночная армия: появление моба", e);
      continue;
    }
    if (!isValid(entity)) continue;
    spawned++;
    try {
      entity.nameTag = L.rankedNameTag(typeId, Math.max(1, L.worldRankForLevel(S.level)), true);
    } catch (e) {
      warnOnce("ночная армия: имя моба", e);
    }
    try {
      entity.setDynamicProperty(C.ARMY_PROPERTY, true);
    } catch (e) {
      // свойство не нужно для работы армии
    }
    ensureSpeed(entity, 0, C.ARMY_MAX_TICKS);
    armyMembers.set(entity.id, {
      entity,
      playerId: player.id,
      until: now + C.ARMY_MAX_TICKS,
      lastSteer: now,
    });
    mobRanks.set(entity.id, Math.max(1, L.worldRankForLevel(S.level)));
  }
  if (spawned > 0) {
    logConsole("Ночная армия: " + spawned + " мобов у игрока " + (player.name || player.id));
    try {
      player.sendMessage(C.CHAT_PREFIX + "§4Ночная армия идёт за тобой.");
    } catch (e) {
      // игрок уже вышел
    }
  }
}

function maybeSpawnArmies(players, now) {
  if (S.level < C.ARMY_MIN_LEVEL) return;
  let timeOfDay;
  let day;
  try {
    timeOfDay = world.getTimeOfDay();
    day = world.getDay();
  } catch (e) {
    warnOnce("время мира", e);
    return;
  }
  if (!L.isNight(timeOfDay)) return;
  for (const player of players) {
    if (armyDay.get(player.id) === day) continue;
    if (!L.isCooldownOver(armyNextAt.get(player.id), now, C.ARMY_COOLDOWN)) continue;
    armyDay.set(player.id, day);
    armyNextAt.set(player.id, now);
    spawnArmyFor(player, day, now);
  }
}

function steerArmies(players, now) {
  if (armyMembers.size === 0) return;
  for (const [id, member] of armyMembers) {
    const entity = member.entity;
    if (!isValid(entity) || now > member.until) {
      armyMembers.delete(id);
      mobRanks.delete(id);
      continue;
    }
    if (!L.isCooldownOver(member.lastSteer, now, C.ARMY_STEER_INTERVAL)) continue;
    member.lastSteer = now;
    let target;
    for (const player of players) {
      if (player.id === member.playerId) {
        target = player;
        break;
      }
    }
    if (!target) continue;
    if (L.horizontalDistance(entity.location, target.location) <= 3) continue;
    const dir = L.directionToward(entity.location, target.location);
    try {
      entity.applyKnockback({ x: dir.x * 0.35, z: dir.z * 0.35 }, 0.05);
    } catch (e) {
      warnOnce("ночная армия: движение к игроку", e);
    }
  }
}

// ============================================================================
//  Главный цикл
// ============================================================================

function accrueTime() {
  S.partial += C.TICK_INTERVAL;
  const result = L.timePoints(S.partial, C.TICKS_PER_POINT);
  S.partial = result.rest;
  if (result.points > 0) addPoints(result.points);
}

function accrueNight() {
  let timeOfDay;
  let day;
  try {
    timeOfDay = world.getTimeOfDay();
    day = world.getDay();
  } catch (e) {
    return;
  }
  if (!L.isNight(timeOfDay)) return;
  if (S.lastNightDay === Math.floor(day)) return;
  S.lastNightDay = Math.floor(day);
  addPoints(C.POINTS_PER_NIGHT);
}

function prune() {
  if (mobRanks.size > 800) mobRanks.clear();
  if (lastAction.size > 1500) lastAction.clear();
  if (bridgeUse.size > 400) bridgeUse.clear();
  if (chainDepth.size > 400) chainDepth.clear();
  if (warned.size > 200) warned.clear();
}

function tick() {
  try {
    loadProgress();
    const players = getPlayers();
    if (players.length === 0) return;
    const now = system.currentTick;
    accrueTime();
    accrueNight();
    checkLevelUp(players);
    scanMobs(players, now);
    steerArmies(players, now);
    maybeSpawnArmies(players, now);
    prune();
  } catch (e) {
    warnOnce("главный цикл", e);
  }
}

// ============================================================================
//  События
// ============================================================================

subscribeSafe("system.runInterval (главный цикл)", () => {
  system.runInterval(tick, C.TICK_INTERVAL);
});

// Очки за убийство враждебного моба игроком.
subscribeSafe("world.afterEvents.entityDie", () => {
  world.afterEvents.entityDie.subscribe((event) => {
    try {
      const dead = event.deadEntity;
      if (!dead) return;
      const typeId = dead.typeId;
      if (!C.HANDLED_TYPES.includes(typeId)) return;

      const cause = event.damageSource ? event.damageSource.cause : undefined;
      const killer = event.damageSource ? event.damageSource.damagingEntity : undefined;
      const killedByPlayer = !!killer && killer.typeId === "minecraft:player";
      // Глубину цепочки читаем до очистки, иначе она потеряется.
      const chainStep = (chainDepth.get(dead.id) || 0) + 1;
      cleanupMob(dead.id);

      if (killedByPlayer) {
        loadProgress();
        addPoints(C.POINTS_PER_KILL);
        checkLevelUp(undefined);
      }

      const exploded =
        C.CREEPER_TYPES.includes(typeId) &&
        (cause === "entityExplosion" || cause === "blockExplosion");
      if (exploded && chainStep <= C.CREEPER_CHAIN_MAX_DEPTH) {
        startChainReaction(dead, chainStep);
      }
    } catch (e) {
      warnOnce("обработка смерти моба", e);
    }
  });
});

// Предмет «Эволюция»: ПКМ показывает состояние эволюции в чате.
subscribeSafe("world.afterEvents.itemUse", () => {
  world.afterEvents.itemUse.subscribe((event) => {
    try {
      const stack = event.itemStack;
      if (!stack || stack.typeId !== C.ITEM_ID) return;
      const player = event.source;
      if (!player || player.typeId !== "minecraft:player") return;
      loadProgress();
      try {
        stack.setLore(L.evolutionLore(S.level, S.points));
      } catch (e) {
        warnOnce("описание предмета «Эволюция»", e);
      }
      writeEvolutionHand(player, stack);
      player.sendMessage(C.CHAT_PREFIX + L.evolutionStatusText(S.level, S.points));
    } catch (e) {
      warnOnce("использование предмета «Эволюция»", e);
    }
  });
});

// Команды: /scriptevent evolving_mobs:status | set_level <0..4> | help
subscribeSafe("system.afterEvents.scriptEventReceive", () => {
  system.afterEvents.scriptEventReceive.subscribe((event) => {
    try {
      const id = String(event.id || "");
      if (!id.startsWith("evolving_mobs:")) return;
      const player =
        event.sourceEntity && event.sourceEntity.typeId === "minecraft:player"
          ? event.sourceEntity
          : undefined;
      const reply = (text) => {
        try {
          if (player) player.sendMessage(text);
          else world.sendMessage(text);
        } catch (e) {
          // получатель недоступен
        }
      };
      loadProgress();
      if (id === "evolving_mobs:status") {
        reply(C.CHAT_PREFIX + L.evolutionStatusText(S.level, S.points));
        return;
      }
      if (id === "evolving_mobs:help") {
        reply(
          C.CHAT_PREFIX +
            "Команды: /scriptevent evolving_mobs:status — состояние эволюции; " +
            "/scriptevent evolving_mobs:set_level <0..4> — поставить уровень мира; " +
            "предмет «Эволюция»: /give @s " +
            C.ITEM_ID
        );
        return;
      }
      if (id === "evolving_mobs:set_level") {
        const level = clampLevel(String(event.message || "").trim());
        S.points = C.LEVEL_THRESHOLDS[level];
        S.level = level;
        saveProgress();
        refreshEvolutionItems(undefined);
        reply(
          C.CHAT_PREFIX +
            "Уровень мира поставлен: " +
            level +
            ". Очки: " +
            S.points +
            ". Ранг мобов: " +
            L.worldRankForLevel(level) +
            "."
        );
        logConsole("Уровень мира поставлен вручную: " + level);
      }
    } catch (e) {
      warnOnce("команда scriptevent", e);
    }
  });
});

// Приветствие при входе: версия, API и текущий уровень мира.
function greetPlayer(player) {
  if (!player || !player.id || greeted.has(player.id)) return;
  greeted.add(player.id);
  loadProgress();
  let text =
    C.CHAT_PREFIX +
    "§aСкрипт загружен. Версия аддона " +
    C.ADDON_VERSION +
    ", API @minecraft/server " +
    C.API_VERSION +
    ". Уровень мира: " +
    S.level +
    " из " +
    C.MAX_WORLD_LEVEL +
    " (очки " +
    S.points +
    "). " +
    "Предмет «Эволюция»: /give @s " +
    C.ITEM_ID;
  if (startupErrors.length > 0) {
    text += " §cОшибки запуска: " + startupErrors.join("; ");
  }
  try {
    player.sendMessage(text);
  } catch (e) {
    warnOnce("приветствие при входе", e);
  }
  refreshEvolutionItems([player]);
}

subscribeSafe("world.afterEvents.playerSpawn", () => {
  world.afterEvents.playerSpawn.subscribe((event) => {
    try {
      if (!event.initialSpawn) return;
      greetPlayer(event.player);
    } catch (e) {
      warnOnce("приветствие при входе", e);
    }
  });
});

subscribeSafe("world.afterEvents.playerJoin", () => {
  world.afterEvents.playerJoin.subscribe((event) => {
    try {
      const id = event.playerId;
      system.runTimeout(() => {
        try {
          for (const player of getPlayers()) {
            if (player.id === id) greetPlayer(player);
          }
        } catch (e) {
          warnOnce("приветствие после входа", e);
        }
      }, 20);
    } catch (e) {
      warnOnce("подписка на вход игрока", e);
    }
  });
});

subscribeSafe("world.afterEvents.playerLeave", () => {
  world.afterEvents.playerLeave.subscribe((event) => {
    try {
      const id = event.playerId;
      if (!id) return;
      greeted.delete(id);
      armyNextAt.delete(id);
      armyDay.delete(id);
      for (const [mobId, member] of armyMembers) {
        if (member.playerId === id) armyMembers.delete(mobId);
      }
    } catch (e) {
      warnOnce("выход игрока", e);
    }
  });
});

logConsole(
  "Скрипт загружается: версия " + C.ADDON_VERSION + ", API @" + C.API_VERSION
);
