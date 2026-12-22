// ============================================================================
//  INFINITE TOTEM 1.0.0 — главный скрипт (Minecraft Bedrock Script API)
// ----------------------------------------------------------------------------
//  Модуль: @minecraft/server 2.12.0 (стабильный, без Beta APIs и без
//  экспериментальных настроек мира).
//
//  Что делает:
//  • обычный смертельный урон: ванильный тотем бессмертия срабатывает как
//    обычно, а скрипт возвращает тот же тотем в ту же руку (основную или
//    вторую) и добавляет огнестойкость I на 800 тиков;
//  • /kill (selfDestruct) и падение в пустоту (void): смертельный удар
//    отменяется, игрок остаётся жив, получает эффекты тотема, а из пустоты
//    переносится на поверхность над своей колонной X/Z; тотем не тратится;
//  • все ошибки пишутся в чат с меткой [Бесконечный тотем].
// ============================================================================

import { world, system, EquipmentSlot } from "@minecraft/server";
import * as C from "./config.js";
import {
  isTotemStack,
  isOutOfWorldCause,
  isFatalDamage,
  isBelowWorld,
  findSurfaceY,
} from "./logic.js";

// Игроки, для которых уже запланировано спасение от /kill или пустоты.
const pendingActivation = new Map();

// Снимки тотема перед обычным смертельным ударом: { [playerId]: plan }.
const restorePlans = new Map();

// ============================================================================
//  Ошибки в чат
// ============================================================================

function reportError(context, error, player) {
  const detail = error && error.message ? error.message : String(error);
  const text = context + ": " + detail;
  try {
    console.warn("[InfiniteTotem] " + text);
  } catch (e) {
    // консоль недоступна — не мешаем работе
  }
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

// ============================================================================
//  Безопасные обёртки над API
// ============================================================================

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
  const eq = getEquippable(player);
  if (!eq) return undefined;

  const main = getStackFromSlot(eq, EquipmentSlot.Mainhand);
  if (isTotemStack(main)) {
    return {
      hand: "main",
      slot: EquipmentSlot.Mainhand,
      hotbarSlot: getSelectedSlot(player),
      stack: main,
    };
  }

  const off = getStackFromSlot(eq, EquipmentSlot.Offhand);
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
//  Возврат тотема после обычного смертельного урона
// ============================================================================

function scheduleRestore(player, held) {
  const id = player.id;
  if (restorePlans.has(id)) return;

  const plan = {
    player,
    hand: held.hand,
    slot: held.slot,
    hotbarSlot: held.hotbarSlot,
    original: copyStack(held.stack),
    amount: held.stack.amount,
    expiresAt: system.currentTick + 5,
  };
  restorePlans.set(id, plan);

  try {
    system.run(() => {
      restoreConsumedTotem(id, true);
    });
  } catch (e) {
    restorePlans.delete(id);
    reportError("планирование возврата тотема", e, player);
  }
}

function restoreConsumedTotem(playerId, expireIfUnchanged) {
  const plan = restorePlans.get(playerId);
  if (!plan) return;

  try {
    if (!plan.player || !isPlayerAlive(plan.player)) {
      restorePlans.delete(playerId);
      return;
    }
    if (system.currentTick > plan.expiresAt + 1) {
      restorePlans.delete(playerId);
      return;
    }

    const current = readHeldStack(plan.player, plan.hand, plan.hotbarSlot, plan.slot);
    const currentAmount = current && typeof current.amount === "number" ? current.amount : 0;

    // Количество не уменьшилось — тотем ещё не израсходован (удар отменён,
    // не смертельный после брони и т.п.).
    if (isTotemStack(current) && currentAmount >= plan.amount) {
      if (expireIfUnchanged) restorePlans.delete(playerId);
      return;
    }

    // В слоте уже другой предмет с таким же или большим количеством —
    // не перезаписываем инвентарь игрока.
    if (!isTotemStack(current) && current && currentAmount >= plan.amount) {
      restorePlans.delete(playerId);
      return;
    }

    const restored = writeHeldStack(
      plan.player,
      plan.hand,
      plan.hotbarSlot,
      plan.slot,
      copyStack(plan.original)
    );
    if (!restored) {
      reportError(
        "не удалось вернуть тотем бессмертия в руку",
        new Error("слот руки недоступен"),
        plan.player
      );
      restorePlans.delete(playerId);
      return;
    }

    restorePlans.delete(playerId);
    applyFireResistance(plan.player);
    showActionBar(plan.player, "§dТотем бессмертия спас тебя и остался в руке.");
  } catch (e) {
    restorePlans.delete(playerId);
    reportError("возврат тотема", e, plan && plan.player);
  }
}

// ============================================================================
//  Спасение от /kill и пустоты (удар отменяется, тотем не тратится)
// ============================================================================

function scheduleActivation(player, cause) {
  const id = player.id;
  if (pendingActivation.has(id)) return;
  pendingActivation.set(id, { cause, tick: system.currentTick });

  try {
    system.run(() => {
      pendingActivation.delete(id);
      activateTotem(player, cause);
    });
  } catch (e) {
    pendingActivation.delete(id);
    reportError("планирование срабатывания тотема", e, player);
  }
}

function activateTotem(player, cause) {
  try {
    if (!isPlayerAlive(player)) return;

    const health = getHealthComponent(player);
    if (!health) {
      reportError("срабатывание тотема", new Error("нет компонента здоровья"), player);
      return;
    }

    // 1. Очищаем зелья и ставим 1 единицу здоровья, как ванильный тотем.
    clearAllEffects(player);
    try {
      const ok = health.setCurrentValue(1);
      if (ok === false) {
        reportError("установка здоровья", new Error("компонент здоровья отклонил значение"), player);
      }
    } catch (e) {
      reportError("установка здоровья", e, player);
    }

    // 2. Выдаём эффекты тотема: регенерация II, поглощение II, огнестойкость I.
    addTotemEffects(player);

    // 3. Если игрок ниже мира (пустота) или удар пришёл от пустоты —
    //    переносим на поверхность над той же колонной X/Z.
    const dimension = player.dimension;
    const location = player.location;
    if (isBelowWorld(location, dimension) || cause === "void") {
      try {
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
      } catch (e) {
        reportError("перенос из пустоты", e, player);
      }
    }

    playTotemFeedback(player);
    showActionBar(player, "§dТотем бессмертия спас тебя и остался в руке.");
  } catch (e) {
    reportError("срабатывание тотема", e, player);
  }
}

// ============================================================================
//  Обработчики событий
// ============================================================================

world.beforeEvents.entityHurt.subscribe((event) => {
  try {
    const player = event.hurtEntity;
    if (!player || player.typeId !== "minecraft:player") return;
    if (!isPlayerAlive(player)) return;

    const held = findHeldTotem(player);
    if (!held) return;

    const cause = getDamageCause(event);

    if (isOutOfWorldCause(cause)) {
      // /kill всегда смертелен; урон пустоты срабатывает только на смертельном ударе.
      const fatal = cause === "selfDestruct" ? true : isFatalDamageForPlayer(player, event.damage);
      if (!fatal) return;

      event.cancel = true;
      scheduleActivation(player, cause);
      return;
    }

    // Обычный смертельный удар: ванильный тотем активируется сам.
    // Запоминаем стак, чтобы вернуть его в ту же руку после срабатывания.
    if (isFatalDamageForPlayer(player, event.damage)) {
      scheduleRestore(player, held);
    }
  } catch (e) {
    reportError(
      "обработка урона",
      e,
      event && event.hurtEntity && event.hurtEntity.typeId === "minecraft:player"
        ? event.hurtEntity
        : undefined
    );
  }
});

world.afterEvents.entityHurt.subscribe((event) => {
  try {
    const player = event.hurtEntity;
    if (!player || player.typeId !== "minecraft:player") return;
    restoreConsumedTotem(player.id, false);
  } catch (e) {
    reportError("обработка урона после события", e);
  }
});

world.afterEvents.playerSpawn.subscribe((event) => {
  try {
    if (!event.initialSpawn) return;
    event.player.sendMessage(
      C.CHAT_PREFIX +
        "§aАддон «Бесконечный тотем» " +
        C.ADDON_VERSION +
        " загружен. Тотем бессмертия не расходуется."
    );
  } catch (e) {
    reportError("приветствие при входе", e, event && event.player);
  }
});
