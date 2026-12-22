// ============================================================================
//  INFINITE TOTEM 1.2.0 — главный скрипт (Minecraft Bedrock Script API)
// ----------------------------------------------------------------------------
//  Модуль: @minecraft/server 2.12.0 (стабильный, без Beta APIs и без
//  экспериментальных настроек мира).
//
//  Что делает:
//  • «Бесконечный тотем» (infinite_totem:infinite_totem) в основной или второй
//    руке спасает игрока от смертельного урона, /kill и пустоты и не
//    расходуется; количество предметов в стаке сохраняется;
//  • смертельный удар отменяется в beforeEvents.entityHurt; скрипт сам ставит
//    здоровье 1, очищает прежние эффекты и выдаёт эффекты тотема
//    (регенерация II 900 тиков, поглощение II 100 тиков, огнестойкость I
//    800 тиков);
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

// Игроки, для которых уже запланировано спасение от смертельного удара.
const pendingActivation = new Map();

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

function isFatalDamageForPlayer(player, damage) {
  const health = getHealthValue(player);
  if (typeof health !== "number") {
    // здоровье не прочиталось: считаем удар смертельным, чтобы спасти игрока
    return true;
  }
  return isFatalDamage(damage, health, getAbsorptionAmplifier(player));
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
      ") остался в руке. Здоровье 1, эффекты тотема выданы." +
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
    ". Бесконечный тотем не расходуется. Тотем бессмертия расходуется как в ваниле.";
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

      // Работаем только с «Бесконечным тотемом». Обычный тотем бессмертия
      // не трогаем: он срабатывает и расходуется как в ваниле.
      const held = findHeldTotem(player);
      if (!held) return;

      const cause = getDamageCause(event);
      const damage =
        typeof event.damage === "number" && Number.isFinite(event.damage)
          ? event.damage
          : 0;
      const health = getHealthValue(player);

      const fatal = cause === "selfDestruct" || isFatalDamageForPlayer(player, damage);
      if (!fatal) {
        logNonFatal(player, cause, damage, health);
        return;
      }

      // Отменяем смертельный удар: «Бесконечный тотем» остаётся в руке.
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
