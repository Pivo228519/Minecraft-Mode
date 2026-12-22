// ============================================================================
//  INFINITE TOTEM 1.1.0 — главный скрипт (Minecraft Bedrock Script API)
// ----------------------------------------------------------------------------
//  Модуль: @minecraft/server 2.12.0 (стабильный, без Beta APIs и без
//  экспериментальных настроек мира).
//
//  Что делает:
//  • «Бесконечный тотем» (infinite_totem:infinite_totem) и ванильный тотем
//    бессмертия (minecraft:totem_of_undying) в основной или второй руке
//    спасают игрока от смертельного урона, /kill и пустоты;
//  • смертельный удар отменяется в beforeEvents.entityHurt, поэтому ванильный
//    тотем не расходуется; скрипт сам ставит здоровье 1, очищает прежние
//    эффекты и выдаёт эффекты тотема (регенерация II 900 тиков, поглощение II
//    100 тиков, огнестойкость I 800 тиков);
//  • из пустоты игрок переносится на поверхность над своей колонной X/Z;
//  • запасной возврат тотема: если ванильный тотем всё же сработал
//    (afterEvents.entityHurt, afterEvents.entityHeal с причиной TotemOfUndying,
//    контроль наличия тотема в руке каждый тик), предмет возвращается в ту же
//    руку и в тот же слот;
//  • диагностика: при входе в мир — сообщение с версией и меткой
//    [Бесконечный тотем], при каждом ударе по игроку с тотемом и при каждом
//    срабатывании — сообщение в чат, что именно произошло; ошибки — в чат.
// ============================================================================

import { world, system, EquipmentSlot } from "@minecraft/server";
import * as C from "./config.js";
import {
  isTotemStack,
  isVanillaTotemType,
  isCustomTotemType,
  isOutOfWorldCause,
  isFatalDamage,
  isBelowWorld,
  findSurfaceY,
} from "./logic.js";

// Ошибки подписки на события (показываются в чат при входе в мир).
const startupErrors = [];

function logConsole(text) {
  try {
    console.warn("[InfiniteTotem] " + text);
  } catch (e) {
    // консоль недоступна — не мешаем работе
  }
}

logConsole("Скрипт загружается: версия " + C.ADDON_VERSION + ", API @" + C.API_VERSION);

// Игроки, для которых уже запланировано спасение от смертельного удара.
const pendingActivation = new Map();

// Планы возврата ванильного тотема: { [playerId]: { snap, tick, expiresAt, cause, damage } }.
const restorePlans = new Map();

// Последний снимок тотема в руке: { [playerId]: snapshot }.
const lastHeld = new Map();

// Последний удар по игроку: { [playerId]: { tick, cause, damage } }.
const lastHurt = new Map();

// Ограничение частоты сообщений о несмертельных ударах: { [playerId]: tick }.
const nonFatalLogAt = new Map();

// Игроки, которым уже показали приветствие/диагностику.
const greeted = new Set();

// ============================================================================
//  Ошибки и сообщения в чат
// ============================================================================

function errorText(error) {
  return error && error.message ? error.message : String(error);
}

function reportError(context, error, player) {
  const text = context + ": " + errorText(error);
  logConsole("Ошибка — " + text);
  const line = C.CHAT_PREFIX + "§cОшибка — " + text;
  if (player) {
    try {
      player.sendMessage(line);
      return;
    } catch (e) {
      // игрок уже вышел — пишем в общий чат
    }
  }
  try {
    world.sendMessage(line);
  } catch (e) {
    // мир ещё не готов
  }
}

// Ошибку из beforeEvents нельзя отправлять в чат напрямую (режим только чтения),
// поэтому откладываем отправку до конца тика.
function deferError(context, error, player) {
  const safePlayer = player;
  try {
    system.run(() => reportError(context, error, safePlayer));
  } catch (e) {
    logConsole("Ошибка — " + context + ": " + errorText(error));
  }
}

function queueMessage(player, text) {
  const safePlayer = player;
  const line = C.CHAT_PREFIX + text;
  try {
    system.run(() => {
      try {
        if (safePlayer.isValid === false) return;
        if (typeof safePlayer.isValid === "function" && !safePlayer.isValid()) return;
        safePlayer.sendMessage(line);
      } catch (e) {
        logConsole("Не удалось отправить сообщение: " + errorText(e));
      }
    });
  } catch (e) {
    logConsole("Не удалось запланировать сообщение: " + errorText(e));
  }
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

// ============================================================================
//  Безопасные обёртки над API
// ============================================================================

function isPlayerEntity(entity) {
  return !!entity && entity.typeId === "minecraft:player";
}

function getEquippable(player) {
  try {
    return player.getComponent("minecraft:equippable");
  } catch (e) {
    return undefined;
  }
}

function getStackFromSlot(eq, slot) {
  if (!eq) return undefined;
  try {
    return eq.getEquipment(slot);
  } catch (e) {
    return undefined;
  }
}

function getContainer(player) {
  try {
    const inventory = player.getComponent("minecraft:inventory");
    return inventory && inventory.container ? inventory.container : undefined;
  } catch (e) {
    return undefined;
  }
}

function getSelectedSlot(player) {
  try {
    const value = player.selectedSlotIndex;
    return typeof value === "number" && Number.isFinite(value) ? value : undefined;
  } catch (e) {
    return undefined;
  }
}

function getHealthComponent(player) {
  try {
    return player.getComponent("minecraft:health");
  } catch (e) {
    return undefined;
  }
}

function getHealthValue(player) {
  const health = getHealthComponent(player);
  try {
    return health ? health.currentValue : undefined;
  } catch (e) {
    return undefined;
  }
}

function getAbsorptionAmplifier(player) {
  try {
    const effect = player.getEffect(C.ABSORPTION_EFFECT);
    return effect && typeof effect.amplifier === "number" ? effect.amplifier : undefined;
  } catch (e) {
    return undefined;
  }
}

function hasEffect(player, typeId) {
  try {
    return !!player.getEffect(typeId);
  } catch (e) {
    return false;
  }
}

function getDamageCause(event) {
  try {
    return event.damageSource ? event.damageSource.cause : undefined;
  } catch (e) {
    return undefined;
  }
}

function isPlayerAlive(player) {
  try {
    if (typeof player.isValid === "function" && !player.isValid()) return false;
    if (player.isValid === false) return false;
    const health = getHealthComponent(player);
    if (health && typeof health.currentValue === "number" && health.currentValue <= 0) {
      return false;
    }
    return true;
  } catch (e) {
    return false;
  }
}

function copyStack(stack) {
  try {
    if (stack && typeof stack.clone === "function") return stack.clone();
  } catch (e) {
    // копия не нужна — вернём исходный стак
  }
  return stack;
}

// Ищет тотем в основной руке (текущий слот хотбара), затем во второй руке.
// Порядок совпадает с ванильным тотемом: сначала основная, потом вторая.
function findHeldTotem(player) {
  const hotbarSlot = getSelectedSlot(player);
  let main;

  // Основную руку читаем из контейнера по выбранному слоту: это надёжно
  // работает и в beforeEvents (режим только чтения).
  if (typeof hotbarSlot === "number") {
    const container = getContainer(player);
    if (container) {
      try {
        main = container.getItem(hotbarSlot);
      } catch (e) {
        main = undefined;
      }
    }
  }
  if (main === undefined) {
    main = getStackFromSlot(getEquippable(player), EquipmentSlot.Mainhand);
  }
  if (isTotemStack(main)) {
    return {
      hand: "main",
      slot: EquipmentSlot.Mainhand,
      hotbarSlot,
      stack: main,
    };
  }

  const off = getStackFromSlot(getEquippable(player), EquipmentSlot.Offhand);
  if (isTotemStack(off)) {
    return {
      hand: "off",
      slot: EquipmentSlot.Offhand,
      hotbarSlot: undefined,
      stack: off,
    };
  }

  return undefined;
}

function readHeldStack(player, hand, hotbarSlot, slot) {
  if (hand === "main" && typeof hotbarSlot === "number") {
    const container = getContainer(player);
    if (container) {
      try {
        return container.getItem(hotbarSlot);
      } catch (e) {
        // слот недоступен — пробуем через экипировку
      }
    }
  }
  const eq = getEquippable(player);
  return getStackFromSlot(eq, slot);
}

function writeHeldStack(player, hand, hotbarSlot, slot, stack) {
  if (hand === "main" && typeof hotbarSlot === "number") {
    const container = getContainer(player);
    if (container) {
      try {
        container.setItem(hotbarSlot, stack);
        return true;
      } catch (e) {
        // слот недоступен — пробуем через экипировку
      }
    }
  }
  const eq = getEquippable(player);
  if (!eq) return false;
  try {
    return eq.setEquipment(slot, stack) !== false;
  } catch (e) {
    return false;
  }
}

function isFatalDamageForPlayer(player, damage) {
  const health = getHealthValue(player);
  if (typeof health !== "number") {
    // здоровье не прочиталось: считаем удар смертельным, чтобы спасти игрока
    return true;
  }
  return isFatalDamage(damage, health, getAbsorptionAmplifier(player));
}

function snapshotOf(held) {
  return {
    hand: held.hand,
    slot: held.slot,
    hotbarSlot: held.hotbarSlot,
    typeId: held.stack.typeId,
    amount: held.stack.amount,
    original: copyStack(held.stack),
  };
}

function formatNumber(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) return "?";
  return String(Math.round(value * 100) / 100);
}

function describeCause(cause) {
  if (cause === "selfDestruct") return "команда /kill (selfDestruct)";
  if (cause === "void") return "пустота (void)";
  return "смертельный урон (" + (cause || "unknown") + ")";
}

function describeHand(hand) {
  return hand === "off" ? "вторая рука" : "основная рука";
}

function describeItem(typeId) {
  if (typeId === C.CUSTOM_TOTEM_ID) return "Бесконечный тотем";
  if (typeId === C.VANILLA_TOTEM_ID) return "Тотем бессмертия";
  return typeId;
}

// ============================================================================
//  Эффекты и обратная связь
// ============================================================================

function clearAllEffects(player) {
  let effects = [];
  try {
    effects = player.getEffects() || [];
  } catch (e) {
    reportError("чтение эффектов", e, player);
    return;
  }
  for (const effect of effects) {
    try {
      player.removeEffect(effect.typeId);
    } catch (e) {
      reportError("очистка эффекта " + effect.typeId, e, player);
    }
  }
}

function addEffectSafe(player, typeId, ticks, amplifier, label) {
  try {
    const result = player.addEffect(typeId, ticks, {
      amplifier,
      showParticles: true,
    });
    if (result === undefined) {
      reportError("эффект " + label, new Error("API не добавил эффект"), player);
    }
  } catch (e) {
    reportError("эффект " + label, e, player);
  }
}

function addTotemEffects(player) {
  addEffectSafe(
    player,
    C.REGENERATION_EFFECT,
    C.REGENERATION_TICKS,
    C.REGENERATION_AMPLIFIER,
    "регенерации"
  );
  addEffectSafe(
    player,
    C.ABSORPTION_EFFECT,
    C.ABSORPTION_TICKS,
    C.ABSORPTION_AMPLIFIER,
    "поглощения"
  );
  addEffectSafe(
    player,
    C.FIRE_RESISTANCE_EFFECT,
    C.FIRE_RESISTANCE_TICKS,
    C.FIRE_RESISTANCE_AMPLIFIER,
    "огнестойкости"
  );
}

function applyFireResistance(player) {
  addEffectSafe(
    player,
    C.FIRE_RESISTANCE_EFFECT,
    C.FIRE_RESISTANCE_TICKS,
    C.FIRE_RESISTANCE_AMPLIFIER,
    "огнестойкости"
  );
}

function playTotemFeedback(player) {
  try {
    player.playSound(C.TOTEM_SOUND, {
      volume: C.TOTEM_SOUND_VOLUME,
      pitch: C.TOTEM_SOUND_PITCH,
    });
  } catch (e) {
    // звук недоступен — не критично
  }
  try {
    const dimension = player.dimension;
    if (dimension && typeof dimension.spawnParticle === "function") {
      dimension.spawnParticle(C.TOTEM_PARTICLE, player.location);
    }
  } catch (e) {
    // частица недоступна — не критично
  }
}

function showActionBar(player, text) {
  try {
    if (player.onScreenDisplay && typeof player.onScreenDisplay.setActionBar === "function") {
      player.onScreenDisplay.setActionBar(text);
    }
  } catch (e) {
    // экран недоступен — не критично
  }
}

// ============================================================================
//  Возврат тотема, если ванильный тотем всё же израсходован
// ============================================================================

function planRestore(player, snap, cause, damage) {
  const existing = restorePlans.get(player.id);
  if (
    existing &&
    existing.snap &&
    existing.snap.typeId === snap.typeId &&
    existing.snap.amount >= snap.amount
  ) {
    return;
  }
  const now = system.currentTick;
  restorePlans.set(player.id, {
    snap: {
      hand: snap.hand,
      slot: snap.slot,
      hotbarSlot: snap.hotbarSlot,
      typeId: snap.typeId,
      amount: snap.amount,
      original: copyStack(snap.original),
    },
    tick: now,
    expiresAt: now + 10,
    cause,
    damage,
  });
}

function addTotemToInventory(player, snap, reason) {
  const stack = copyStack(snap.original);
  const container = getContainer(player);
  let left = stack;
  if (container && typeof container.addItem === "function") {
    try {
      left = container.addItem(stack);
    } catch (e) {
      left = stack;
    }
  }
  if (!left) {
    finishRestore(player, snap, reason);
    return true;
  }
  try {
    const dimension = player.dimension;
    if (dimension && typeof dimension.spawnItem === "function") {
      dimension.spawnItem(left, player.location);
      finishRestore(player, snap, reason);
      return true;
    }
  } catch (e) {
    // ниже сообщим об ошибке
  }
  reportError(
    "не удалось вернуть тотем в руку",
    new Error("рука и инвентарь заняты"),
    player
  );
  return false;
}

function finishRestore(player, snap, reason) {
  applyFireResistance(player);
  showActionBar(player, "§dТотем бессмертия спас тебя и остался в руке.");
  const handText =
    snap.hand === "off"
      ? "во вторую руку"
      : typeof snap.hotbarSlot === "number"
        ? "в основную руку (слот " + (snap.hotbarSlot + 1) + ")"
        : "в основную руку";
  const line =
    C.CHAT_PREFIX +
    "§a" +
    describeItem(snap.typeId) +
    " возвращён " +
    handText +
    ": " +
    reason +
    ", количество " +
    snap.amount +
    ". Огнестойкость I на " +
    Math.round(C.FIRE_RESISTANCE_TICKS / 20) +
    " с.";
  try {
    player.sendMessage(line);
  } catch (e) {
    reportError("сообщение о возврате тотема", e, player);
  }
}

// Возвращает тотем в руку из снимка, если его там меньше, чем было.
// Повторный вызов безопасен: если тотем уже на месте, ничего не делает.
function restoreTotem(player, snap, reason) {
  if (!snap || !player || !isPlayerAlive(player)) return false;
  try {
    const current = readHeldStack(player, snap.hand, snap.hotbarSlot, snap.slot);
    const sameType = !!current && current.typeId === snap.typeId;
    const currentAmount =
      current && typeof current.amount === "number" ? current.amount : 0;

    if (sameType && currentAmount >= snap.amount) {
      return false;
    }
    if (current && !sameType) {
      return addTotemToInventory(player, snap, reason);
    }

    const ok = writeHeldStack(
      player,
      snap.hand,
      snap.hotbarSlot,
      snap.slot,
      copyStack(snap.original)
    );
    if (!ok) {
      return addTotemToInventory(player, snap, reason);
    }
    finishRestore(player, snap, reason);
    return true;
  } catch (e) {
    reportError("возврат тотема", e, player);
    return false;
  }
}

function handleRestorePlan(player, plan) {
  if (!plan || !plan.snap) return false;
  const snap = plan.snap;
  const current = readHeldStack(player, snap.hand, snap.hotbarSlot, snap.slot);
  const sameType = !!current && current.typeId === snap.typeId;
  const currentAmount =
    current && typeof current.amount === "number" ? current.amount : 0;

  if (sameType && currentAmount >= snap.amount) {
    // Тотем на месте: ванильный тотем не израсходован (удар отменён).
    return false;
  }
  if (current && !sameType) {
    // В слоте уже другой предмет — не перезаписываем его.
    restorePlans.delete(player.id);
    return false;
  }
  restorePlans.delete(player.id);
  const reason =
    "запасной возврат после срабатывания (" + describeCause(plan.cause) + ")";
  return restoreTotem(player, snap, reason);
}

// ============================================================================
//  Спасение от смертельного удара, /kill и пустоты
// ============================================================================

function scheduleActivation(player, info) {
  const id = player.id;
  if (pendingActivation.has(id)) return;
  pendingActivation.set(id, true);

  try {
    system.run(() => {
      pendingActivation.delete(id);
      activateTotem(player, info);
    });
  } catch (e) {
    pendingActivation.delete(id);
    reportError("планирование срабатывания тотема", e, player);
  }
}

function activateTotem(player, info) {
  try {
    if (!isPlayerAlive(player)) {
      logConsole(
        "Спасение не выполнено: игрок уже мёртв (" +
          describeCause(info.cause) +
          ", " +
          info.typeId +
          ")"
      );
      return;
    }

    // 1. Очищаем прежние эффекты и ставим 1 единицу здоровья, как ванильный тотем.
    clearAllEffects(player);
    const health = getHealthComponent(player);
    if (!health) {
      reportError("срабатывание тотема", new Error("нет компонента здоровья"), player);
    } else {
      try {
        const ok = health.setCurrentValue(1);
        if (ok === false) {
          reportError(
            "установка здоровья",
            new Error("компонент здоровья отклонил значение"),
            player
          );
        }
      } catch (e) {
        reportError("установка здоровья", e, player);
      }
    }

    // 2. Выдаём эффекты тотема: регенерация II, поглощение II, огнестойкость I.
    addTotemEffects(player);

    // 3. Если игрок ниже мира или удар пришёл от пустоты —
    //    переносим на поверхность над той же колонной X/Z.
    const dimension = player.dimension;
    const location = player.location;
    let teleportText = "";
    if (info.cause === "void" || isBelowWorld(location, dimension)) {
      try {
        const fromY = location.y;
        const surfaceY = findSurfaceY(dimension, location.x, location.z);
        const target = {
          x: Math.floor(location.x) + 0.5,
          y: surfaceY,
          z: Math.floor(location.z) + 0.5,
        };
        player.teleport(target, {
          dimension,
          checkForBlocks: false,
          keepVelocity: false,
        });
        try {
          player.clearVelocity();
        } catch (e) {
          // скорость сбрасывается по возможности
        }
        teleportText =
          " Перенос из пустоты: y " +
          formatNumber(fromY) +
          " → " +
          formatNumber(target.y) +
          ", X/Z " +
          formatNumber(target.x) +
          ", " +
          formatNumber(target.z) +
          ".";
      } catch (e) {
        reportError("перенос из пустоты", e, player);
        teleportText = " Перенос из пустоты не удался (ошибка в чате).";
      }
    }

    playTotemFeedback(player);
    showActionBar(player, "§dТотем бессмертия спас тебя и остался в руке.");

    const line =
      C.CHAT_PREFIX +
      "§aТотем сработал: " +
      describeCause(info.cause) +
      ". Урон " +
      formatNumber(info.damage) +
      ", здоровье было " +
      formatNumber(info.health) +
      ". " +
      describeItem(info.typeId) +
      " (" +
      describeHand(info.hand) +
      ") остался в руке. Здоровье 1, эффекты тотема выданы." +
      teleportText;
    try {
      player.sendMessage(line);
    } catch (e) {
      reportError("сообщение о срабатывании тотема", e, player);
    }

    // Если ванильный тотем на месте — запасной план возврата больше не нужен.
    const plan = restorePlans.get(player.id);
    if (plan) {
      handleRestorePlan(player, plan);
      restorePlans.delete(player.id);
    }
  } catch (e) {
    reportError("срабатывание тотема", e, player);
  }
}

// ============================================================================
//  Контроль наличия тотема в руке (запасной механизм каждый тик)
// ============================================================================

function looksLikeTotemActivation(player) {
  const health = getHealthValue(player);
  if (typeof health === "number" && health <= 1) return true;
  return (
    hasEffect(player, C.REGENERATION_EFFECT) &&
    hasEffect(player, C.ABSORPTION_EFFECT)
  );
}

function monitorPlayer(player, now) {
  if (!isPlayerAlive(player)) return;
  const held = findHeldTotem(player);

  if (held) {
    const snap = snapshotOf(held);
    snap.tick = now;
    lastHeld.set(player.id, snap);
    return;
  }

  const prev = lastHeld.get(player.id);
  if (!prev) return;

  // Игрок больше не держит тотем. Возвращаем его только если есть признаки
  // срабатывания тотема (здоровье 1 или эффекты регенерации и поглощения),
  // либо если был план возврата. Иначе это обычное перемещение предмета.
  if (!looksLikeTotemActivation(player)) {
    if (now - (prev.tick || 0) > 100) lastHeld.delete(player.id);
    return;
  }

  const reason = "контроль наличия тотема в руке (тик " + now + ")";
  if (restoreTotem(player, prev, reason)) {
    lastHeld.delete(player.id);
  }
}

function monitorTick() {
  try {
    const now = system.currentTick;

    for (const [id, plan] of Array.from(restorePlans.entries())) {
      if (now > plan.expiresAt) {
        restorePlans.delete(id);
      }
    }

    let players = [];
    try {
      players = world.getAllPlayers() || [];
    } catch (e) {
      players = [];
    }

    for (const player of players) {
      try {
        monitorPlayer(player, now);
      } catch (e) {
        reportError("контроль тотема", e, player);
      }
    }
  } catch (e) {
    logConsole("Ошибка контроля тотема: " + errorText(e));
  }
}

// ============================================================================
//  Приветствие и диагностика при входе в мир
// ============================================================================

function greetPlayer(player) {
  if (!player || greeted.has(player.id)) return;
  greeted.add(player.id);
  let text =
    C.CHAT_PREFIX +
    "§aСкрипт загружен. Версия аддона " +
    C.ADDON_VERSION +
    ", API @minecraft/server " +
    C.API_VERSION +
    ". Бесконечный тотем и Тотем бессмертия не расходуются.";
  if (startupErrors.length > 0) {
    text += " §cОшибки запуска: " + startupErrors.join("; ");
  }
  try {
    player.sendMessage(text);
    logConsole("Приветствие отправлено игроку " + (player.name || player.id));
  } catch (e) {
    reportError("приветствие при входе", e, player);
  }
}

// ============================================================================
//  Обработчики событий
// ============================================================================

subscribeSafe("world.beforeEvents.entityHurt", () => {
  world.beforeEvents.entityHurt.subscribe((event) => {
    let player;
    try {
      player = event.hurtEntity;
      if (!isPlayerEntity(player)) return;
      if (!isPlayerAlive(player)) return;

      const held = findHeldTotem(player);
      if (!held) return;

      const cause = getDamageCause(event);
      const damage =
        typeof event.damage === "number" && Number.isFinite(event.damage)
          ? event.damage
          : 0;
      const health = getHealthValue(player);
      const snap = snapshotOf(held);
      const tracked = copySnapshotForTracking(snap);
      tracked.tick = system.currentTick;
      lastHeld.set(player.id, tracked);

      if (isVanillaTotemType(held.stack.typeId)) {
        // Запасной план: если отмена не сработает и ванильный тотем
        // израсходуется, вернуть его в ту же руку.
        planRestore(player, snap, cause, damage);
      }

      const fatal = cause === "selfDestruct" || isFatalDamageForPlayer(player, damage);
      if (!fatal) {
        logNonFatal(player, cause, damage, health);
        return;
      }

      // Отменяем смертельный удар сами: ванильный тотем остаётся в руке,
      // а «Бесконечный тотем» работает так же, как ванильный.
      event.cancel = true;
      scheduleActivation(player, {
        cause,
        damage,
        health,
        hand: held.hand,
        hotbarSlot: held.hotbarSlot,
        typeId: held.stack.typeId,
        amount: held.stack.amount,
      });
      logConsole(
        "Смертельный удар отменён: " +
          describeCause(cause) +
          ", урон " +
          formatNumber(damage) +
          ", здоровье " +
          formatNumber(health) +
          ", " +
          held.stack.typeId +
          " (" +
          describeHand(held.hand) +
          ")"
      );
    } catch (e) {
      deferError("обработка урона", e, isPlayerEntity(player) ? player : undefined);
    }
  });
});

function copySnapshotForTracking(snap) {
  return {
    hand: snap.hand,
    slot: snap.slot,
    hotbarSlot: snap.hotbarSlot,
    typeId: snap.typeId,
    amount: snap.amount,
    original: copyStack(snap.original),
  };
}

function logNonFatal(player, cause, damage, health) {
  const now = system.currentTick;
  const last = nonFatalLogAt.get(player.id);
  if (typeof last === "number" && now - last < 20) return;
  nonFatalLogAt.set(player.id, now);
  queueMessage(
    player,
    "Урон " +
      (cause || "unknown") +
      " (" +
      formatNumber(damage) +
      "), здоровье " +
      formatNumber(health) +
      " — не смертельный, тотем не тронут."
  );
}

subscribeSafe("world.afterEvents.entityHurt", () => {
  world.afterEvents.entityHurt.subscribe((event) => {
    try {
      const player = event.hurtEntity;
      if (!isPlayerEntity(player)) return;
      const cause = getDamageCause(event);
      const damage =
        typeof event.damage === "number" && Number.isFinite(event.damage)
          ? event.damage
          : 0;
      lastHurt.set(player.id, { tick: system.currentTick, cause, damage });

      const plan = restorePlans.get(player.id);
      if (plan) {
        handleRestorePlan(player, plan);
      }
    } catch (e) {
      reportError("обработка урона после события", e);
    }
  });
});

subscribeSafe("world.afterEvents.entityHeal", () => {
  world.afterEvents.entityHeal.subscribe((event) => {
    try {
      const player = event.healedEntity;
      if (!isPlayerEntity(player)) return;
      const source = event.healSource;
      const cause = source && source.cause !== undefined ? String(source.cause) : "";
      if (cause.toLowerCase().indexOf("totem") < 0) return;

      // Ванильный тотем сработал, значит наш beforeEvent удар не отменил.
      const plan = restorePlans.get(player.id);
      const snap = plan && plan.snap ? plan.snap : lastHeld.get(player.id);
      restorePlans.delete(player.id);
      logConsole(
        "Событие лечения тотемом: " +
          (player.name || player.id) +
          ", причина " +
          cause +
          (snap ? ", возвращаю " + snap.typeId : ", снимка тотема нет")
      );
      if (!snap) return;
      const restored = restoreTotem(
        player,
        snap,
        "возврат после события лечения тотемом (" + cause + ")"
      );
      if (restored) lastHeld.delete(player.id);
    } catch (e) {
      reportError("обработка лечения тотемом", e);
    }
  });
});

subscribeSafe("world.afterEvents.playerSpawn", () => {
  world.afterEvents.playerSpawn.subscribe((event) => {
    try {
      if (!event.initialSpawn) return;
      greetPlayer(event.player);
    } catch (e) {
      reportError("приветствие при входе", e, event && event.player);
    }
  });
});

subscribeSafe("world.afterEvents.playerJoin", () => {
  world.afterEvents.playerJoin.subscribe((event) => {
    try {
      const id = event.playerId;
      system.runTimeout(() => {
        try {
          const players = world.getAllPlayers() || [];
          const player = players.find((p) => p && p.id === id);
          if (player) greetPlayer(player);
        } catch (e) {
          logConsole("Не удалось показать приветствие после входа: " + errorText(e));
        }
      }, 20);
    } catch (e) {
      reportError("подписка на вход игрока", e);
    }
  });
});

subscribeSafe("world.afterEvents.playerLeave", () => {
  world.afterEvents.playerLeave.subscribe((event) => {
    try {
      const id = event.playerId || (event.player && event.player.id);
      if (!id) return;
      handledPlayerLeave(id);
    } catch (e) {
      logConsole("Ошибка очистки при выходе игрока: " + errorText(e));
    }
  });
});

function handledPlayerLeave(id) {
  pendingActivation.delete(id);
  restorePlans.delete(id);
  lastHeld.delete(id);
  lastHurt.delete(id);
  nonFatalLogAt.delete(id);
  greeted.delete(id);
}

subscribeSafe("system.runInterval", () => {
  system.runInterval(monitorTick, 1);
});
