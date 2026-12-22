// ============================================================================
//  INFINITE TOTEM 1.3.0 — главный скрипт (Minecraft Bedrock Script API)
// ----------------------------------------------------------------------------
//  Модуль: @minecraft/server 2.12.0 (стабильный, без Beta APIs и без
//  экспериментальных настроек мира).
//
//  Что делает:
//  • «Бесконечный тотем» (infinite_totem:infinite_totem) в основной или второй
//    руке спасает игрока от смертельного урона, /kill и пустоты и не
//    расходуется; количество предметов в стаке сохраняется;
//  • перезарядки нет: каждый смертельный удар отменяется заново, даже если
//    удары идут каждый тик или несколько ударов пришли в одном тике. После
//    каждого срабатывания здоровье снова становится 1, прежние эффекты
//    очищаются и эффекты тотема выдаются заново (регенерация II 900 тиков,
//    поглощение II 100 тиков, огнестойкость I 800 тиков);
//  • поглощение не учитывается при проверке смертельности: удар отменяется,
//    если урон не меньше текущего здоровья. Так удар, который проходит сквозь
//    остаток поглощения, тоже отменяется;
//  • три уровня защиты: beforeEvents.entityHurt (отмена до урона),
//    afterEvents.entityHurt (если удар всё же прошёл и здоровье упало до 0)
//    и контроль здоровья каждый тик, пока тотем в руке;
//  • из пустоты игрок переносится на поверхность над своей колонной X/Z;
//  • обычный тотем бессмертия (minecraft:totem_of_undying) скрипт не трогает:
//    он срабатывает и расходуется как в ваниле;
//  • диагностика: при входе в мир — сообщение с версией и меткой
//    [Бесконечный тотем], при ударе по игроку с Бесконечным тотемом и при
//    каждом срабатывании — сообщение в чат, что именно произошло; ошибки —
//    в чат.
// ============================================================================

import { world, system, EquipmentSlot } from "@minecraft/server";
import * as C from "./config.js";
import {
  isInfiniteTotemStack,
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

// Игроки, для которых спасение уже запланировано на конец этого тика.
// Это защита только от двойного запуска в одном тике, а не перезарядка:
// отмена смертельного удара в beforeEvents работает всегда.
const pendingActivation = new Map();

// Ограничение частоты сообщений о несмертельных ударах: { [playerId]: tick }.
// Влияет только на текст в чате, на срабатывание тотема не влияет.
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

function isEntityValid(entity) {
  try {
    if (!entity) return false;
    if (entity.isValid === false) return false;
    if (typeof entity.isValid === "function" && !entity.isValid()) return false;
    return true;
  } catch (e) {
    return false;
  }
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

function getDamageCause(event) {
  try {
    return event.damageSource ? event.damageSource.cause : undefined;
  } catch (e) {
    return undefined;
  }
}

function getDamageValue(event) {
  try {
    return typeof event.damage === "number" && Number.isFinite(event.damage)
      ? event.damage
      : undefined;
  } catch (e) {
    return undefined;
  }
}

// Ищет «Бесконечный тотем» в основной руке (текущий слот хотбара), затем во
// второй руке. Обычный тотем бессмертия не ищем: его скрипт не трогает.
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
  if (isInfiniteTotemStack(main)) {
    return {
      hand: "main",
      slot: EquipmentSlot.Mainhand,
      hotbarSlot,
      stack: main,
    };
  }

  const off = getStackFromSlot(getEquippable(player), EquipmentSlot.Offhand);
  if (isInfiniteTotemStack(off)) {
    return {
      hand: "off",
      slot: EquipmentSlot.Offhand,
      hotbarSlot: undefined,
      stack: off,
    };
  }

  return undefined;
}

// Смертельность считается только по здоровью: поглощение не учитывается,
// потому что его остаток в игре не прочитать. Если здоровье не прочиталось,
// удар считается смертельным, чтобы точно спасти игрока.
function isFatalDamageForPlayer(player, damage) {
  const health = getHealthValue(player);
  if (typeof health !== "number" || !Number.isFinite(health)) {
    return true;
  }
  return isFatalDamage(damage, health);
}

function formatNumber(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) return "?";
  return String(Math.round(value * 100) / 100);
}

function describeCause(cause) {
  if (cause === "selfDestruct") return "команда /kill (selfDestruct)";
  if (cause === "void") return "пустота (void)";
  if (cause === "watchdog") return "контроль здоровья (watchdog)";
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

// Немедленное спасение (вне beforeEvents): из afterEvents.entityHurt и из
// контроля здоровья каждый тик. Без перезарядки и без паузы.
function rescuePlayerNow(player, info) {
  const id = player.id;
  if (pendingActivation.has(id)) return;
  pendingActivation.set(id, true);
  try {
    activateTotem(player, info);
  } catch (e) {
    reportError("спасение игрока", e, player);
  } finally {
    pendingActivation.delete(id);
  }
}

function activateTotem(player, info) {
  try {
    if (!isEntityValid(player)) {
      logConsole(
        "Спасение не выполнено: игрок недоступен (" +
          describeCause(info.cause) +
          ", " +
          info.typeId +
          ")"
      );
      return;
    }

    // 1. Очищаем прежние эффекты и ставим 1 единицу здоровья, как ванильный
    //    тотем. Это выполняется после каждого срабатывания, даже если игрок
    //    уже был на нуле здоровья.
    clearAllEffects(player);
    const health = getHealthComponent(player);
    if (!health) {
      reportError("срабатывание тотема", new Error("нет компонента здоровья"), player);
    } else {
      try {
        const ok = health.setCurrentValue(C.SAFE_HEALTH);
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

    // 2. Заново выдаём эффекты тотема: регенерация II, поглощение II,
    //    огнестойкость I.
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
    showActionBar(player, "§dБесконечный тотем спас тебя и остался в руке.");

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
      ") остался в руке. Здоровье " +
      C.SAFE_HEALTH +
      ", эффекты тотема выданы." +
      teleportText;
    try {
      player.sendMessage(line);
    } catch (e) {
      reportError("сообщение о срабатывании тотема", e, player);
    }
  } catch (e) {
    reportError("срабатывание тотема", e, player);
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
    ". Бесконечный тотем не расходуется и срабатывает при каждом смертельном ударе без перезарядки. Тотем бессмертия расходуется как в ваниле.";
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
      if (!isEntityValid(player)) return;

      // Работаем только с «Бесконечным тотемом». Обычный тотем бессмертия
      // не трогаем: он срабатывает и расходуется как в ваниле.
      const held = findHeldTotem(player);
      if (!held) return;

      const cause = getDamageCause(event);
      const damageValue = getDamageValue(event);
      const damage = typeof damageValue === "number" ? damageValue : 0;
      const health = getHealthValue(player);

      const fatal =
        cause === "selfDestruct" ||
        damageValue === undefined ||
        isFatalDamageForPlayer(player, damage);
      if (!fatal) {
        logNonFatal(player, cause, damage, health);
        return;
      }

      // Отменяем смертельный удар каждый раз: «Бесконечный тотем» остаётся
      // в руке, перезарядки нет.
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

// Запасная защита: если удар всё же прошёл (beforeEvent не сработал или был
// пропущен) и здоровье упало до 0, сразу восстанавливаем игрока.
subscribeSafe("world.afterEvents.entityHurt", () => {
  world.afterEvents.entityHurt.subscribe((event) => {
    let player;
    try {
      player = event.hurtEntity;
      if (!isPlayerEntity(player)) return;
      if (!isEntityValid(player)) return;

      const held = findHeldTotem(player);
      if (!held) return;

      const health = getHealthValue(player);
      if (typeof health !== "number" || health > 0) return;

      const damageValue = getDamageValue(event);
      rescuePlayerNow(player, {
        cause: getDamageCause(event),
        damage: typeof damageValue === "number" ? damageValue : 0,
        health,
        hand: held.hand,
        hotbarSlot: held.hotbarSlot,
        typeId: held.stack.typeId,
        amount: held.stack.amount,
      });
      logConsole(
        "Запасное спасение после удара: здоровье " +
          formatNumber(health) +
          ", " +
          held.stack.typeId +
          " (" +
          describeHand(held.hand) +
          ")"
      );
    } catch (e) {
      logConsole("Ошибка запасного спасения после удара: " + errorText(e));
    }
  });
});

// Контроль здоровья каждый тик, пока «Бесконечный тотем» в руке.
// Если здоровье упало до 0 (например, удар не пришёл в события), спасаем.
function guardPlayersTick() {
  let players = [];
  try {
    players = world.getAllPlayers() || [];
  } catch (e) {
    return;
  }
  for (const player of players) {
    try {
      if (!isPlayerEntity(player) || !isEntityValid(player)) continue;
      const held = findHeldTotem(player);
      if (!held) continue;
      const health = getHealthValue(player);
      if (typeof health !== "number" || health > 0) continue;
      if (pendingActivation.has(player.id)) continue;
      rescuePlayerNow(player, {
        cause: "watchdog",
        damage: 0,
        health,
        hand: held.hand,
        hotbarSlot: held.hotbarSlot,
        typeId: held.stack.typeId,
        amount: held.stack.amount,
      });
    } catch (e) {
      logConsole("Ошибка контроля здоровья: " + errorText(e));
    }
  }
}

subscribeSafe("system.runInterval (контроль здоровья)", () => {
  system.runInterval(guardPlayersTick, 1);
});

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
  nonFatalLogAt.delete(id);
  greeted.delete(id);
}
