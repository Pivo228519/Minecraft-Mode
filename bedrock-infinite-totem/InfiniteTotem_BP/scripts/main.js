// ============================================================================
//  INFINITE TOTEM 1.6.0 — главный скрипт (Minecraft Bedrock Script API)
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
//  • счётчик спасений хранится на самом предмете (динамическое свойство
//    «infinite_totem:saves»); число показывается в описании предмета (lore)
//    строкой «Спасений: N» и обновляется после каждого срабатывания;
//  • при спасении от игрока расходится волна: все сущности (мобы и другие
//    игроки, кроме владельца тотема) в радиусе 5 блоков получают 10 единиц
//    урона с владельцем тотема как источником и отбрасываются от игрока
//    наружу; по окружности радиуса 5 блоков появляются частицы и звучит звук
//    волны. Урон волны не запускает новую волну: если волна сработала по
//    игроку с Бесконечным тотемом, его тотем спасает его, но новой волны нет;
//  • обычный тотем бессмертия (minecraft:totem_of_undying) скрипт не трогает:
//    он срабатывает и расходуется как в ваниле;
//  • чат и экран: при входе в мир — приветствие с версией и меткой
//    [Бесконечный тотем]; при уроне и срабатывании тотема в чат и на экран
//    (в том числе над хотбаром) ничего не пишется; ошибки (исключения) — в чат.
// ============================================================================

import { world, system, EquipmentSlot } from "@minecraft/server";
import * as C from "./config.js";
import {
  isInfiniteTotemStack,
  isFatalDamage,
  isBelowWorld,
  findSurfaceY,
  incrementSaveCount,
  formatSaveLore,
  isInWaveRadius,
  knockbackVector,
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

// Тик, в котором сущность получила урон от волны тотема: { [entityId]: tick }.
// Урон в этом окне не запускает новую волну, поэтому два игрока с тотемами
// рядом не бьют друг друга бесконечно.
const waveHitAt = new Map();

function markWaveDamage(entity) {
  if (!entity || !entity.id) return;
  waveHitAt.set(entity.id, system.currentTick);
}

function isWaveDamage(entityId) {
  const at = waveHitAt.get(entityId);
  if (typeof at !== "number") return false;
  const age = system.currentTick - at;
  return age >= 0 && age <= C.WAVE_MARK_TICKS;
}

// Ограничение частоты записей в консоль о несмертельных ударах:
// { [playerId]: tick }. В чат ничего не пишется.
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

// ============================================================================
//  Счётчик спасений на предмете
// ============================================================================

function fallbackSavePropertyId(player) {
  const id = player && player.id ? String(player.id) : "unknown";
  return C.SAVE_FALLBACK_PROPERTY_PREFIX + id;
}

function readFallbackSaveCount(player) {
  try {
    const value = world.getDynamicProperty(fallbackSavePropertyId(player));
    if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
      return Math.floor(value);
    }
  } catch (e) {
    // запасное хранилище недоступно
  }
  return undefined;
}

function writeFallbackSaveCount(player, count) {
  try {
    world.setDynamicProperty(fallbackSavePropertyId(player), count);
    return true;
  } catch (e) {
    logConsole("Не удалось сохранить счётчик спасений в мире: " + errorText(e));
    return false;
  }
}

// Записывает изменённый предмет (со свойством счётчика и строкой lore) обратно
// в тот слот, из которого он был взят.
function writeStackBackToHand(player, held, stack) {
  if (!held || !stack) return false;
  if (held.hand === "main") {
    if (typeof held.hotbarSlot === "number") {
      const container = getContainer(player);
      if (container) {
        try {
          container.setItem(held.hotbarSlot, stack);
          return true;
        } catch (e) {
          logConsole("Не удалось записать тотем в слот: " + errorText(e));
        }
      }
    }
    return false;
  }
  if (held.hand === "off") {
    const eq = getEquippable(player);
    if (eq) {
      try {
        eq.setEquipment(EquipmentSlot.Offhand, stack);
        return true;
      } catch (e) {
        logConsole("Не удалось записать тотем во вторую руку: " + errorText(e));
      }
    }
  }
  return false;
}

// Увеличивает счётчик спасений на 1, обновляет lore и кладёт предмет обратно
// в руку. Основное хранилище — динамическое свойство предмета; если предмет
// его не принимает, используется запасное свойство мира на игрока.
function updateSaveCounter(player, held) {
  const stack = held && held.stack;
  if (!stack) return { count: undefined, storedOnItem: false };

  let current = 0;
  let hasItemValue = false;
  try {
    const value = stack.getDynamicProperty(C.SAVE_COUNT_PROPERTY);
    if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
      current = Math.floor(value);
      hasItemValue = true;
    }
  } catch (e) {
    logConsole("Не удалось прочитать счётчик с предмета: " + errorText(e));
  }
  if (!hasItemValue) {
    const fallback = readFallbackSaveCount(player);
    if (typeof fallback === "number") current = fallback;
  }

  const next = incrementSaveCount(current);
  let storedOnItem = true;
  try {
    stack.setDynamicProperty(C.SAVE_COUNT_PROPERTY, next);
  } catch (e) {
    storedOnItem = false;
    logConsole(
      "Предмет не принял счётчик, используется запасное хранилище: " + errorText(e)
    );
    writeFallbackSaveCount(player, next);
  }

  try {
    stack.setLore([formatSaveLore(next)]);
  } catch (e) {
    reportError("обновление описания тотема", e, player);
  }

  if (!writeStackBackToHand(player, held, stack)) {
    reportError(
      "сохранение счётчика спасений",
      new Error("не удалось записать тотем обратно в руку"),
      player
    );
  }

  return { count: next, storedOnItem };
}

// ============================================================================
//  Волна при срабатывании тотема
// ============================================================================

// Цель волны — живая сущность (моб или игрок) кроме владельца тотема.
// Предметы, стрелы и прочие сущности без здоровья пропускаются.
function isWaveTarget(entity, owner) {
  if (!entity || !owner) return false;
  try {
    if (entity.id === owner.id) return false;
  } catch (e) {
    return false;
  }
  if (!isEntityValid(entity)) return false;
  try {
    if (typeof entity.getComponent === "function") {
      let health;
      try {
        health = entity.getComponent("minecraft:health");
      } catch (e) {
        return false;
      }
      if (!health) return false;
    }
  } catch (e) {
    // проверка не удалась — считаем сущность целью
  }
  return true;
}

function applyWaveKnockback(entity, force, verticalStrength) {
  try {
    entity.applyKnockback({ x: force.x, z: force.z }, verticalStrength);
    return true;
  } catch (e) {
    // запасной вариант — прямой импульс
  }
  try {
    entity.applyImpulse({ x: force.x, y: verticalStrength, z: force.z });
    return true;
  } catch (e) {
    logConsole("Волна тотема: отброс не удался: " + errorText(e));
    return false;
  }
}

function playWaveVisuals(player, origin) {
  try {
    const dimension = player.dimension;
    if (dimension && typeof dimension.playSound === "function") {
      dimension.playSound(C.WAVE_SOUND, origin, {
        volume: C.WAVE_SOUND_VOLUME,
        pitch: C.WAVE_SOUND_PITCH,
      });
    } else {
      player.playSound(C.WAVE_SOUND, {
        volume: C.WAVE_SOUND_VOLUME,
        pitch: C.WAVE_SOUND_PITCH,
      });
    }
  } catch (e) {
    // звук недоступен — не критично
  }
  try {
    const dimension = player.dimension;
    if (!dimension || typeof dimension.spawnParticle !== "function") return;
    for (let i = 0; i < C.WAVE_PARTICLE_COUNT; i++) {
      const angle = (Math.PI * 2 * i) / C.WAVE_PARTICLE_COUNT;
      try {
        dimension.spawnParticle(C.WAVE_PARTICLE, {
          x: origin.x + Math.cos(angle) * C.WAVE_RADIUS,
          y: origin.y + 0.5,
          z: origin.z + Math.sin(angle) * C.WAVE_RADIUS,
        });
      } catch (e) {
        // частица вне загруженного чанка — пропускаем
      }
    }
  } catch (e) {
    // частицы недоступны — не критично
  }
}

// Все сущности в радиусе 5 блоков (кроме владельца тотема) получают 10 единиц
// урона и отбрасываются от игрока наружу явным импульсом.
function runTotemWave(player, origin) {
  const dimension = player.dimension;
  if (!dimension || typeof dimension.getEntities !== "function") {
    return { hit: 0 };
  }
  let entities = [];
  try {
    entities =
      dimension.getEntities({ location: origin, maxDistance: C.WAVE_RADIUS }) || [];
  } catch (e) {
    reportError("волна тотема: поиск сущностей", e, player);
    return { hit: 0 };
  }
  let hit = 0;
  for (const entity of entities) {
    try {
      if (!isWaveTarget(entity, player)) continue;
      const targetLocation = entity.location;
      if (!isInWaveRadius(origin, targetLocation, C.WAVE_RADIUS)) continue;
      const force = knockbackVector(origin, targetLocation, C.WAVE_STRENGTH);
      applyWaveKnockback(entity, force, C.WAVE_VERTICAL_STRENGTH);
      markWaveDamage(entity);
      try {
        // Владелец тотема передаётся источником урона: с причиной entityAttack
        // игра без источника урон не применяет.
        entity.applyDamage(C.WAVE_DAMAGE, {
          cause: "entityAttack",
          damagingEntity: player,
        });
      } catch (e) {
        if (entity && entity.id) waveHitAt.delete(entity.id);
        logConsole(
          "Волна тотема: урон не прошёл (" +
            (entity.typeId || "?") +
            "): " +
            errorText(e)
        );
      }
      hit++;
    } catch (e) {
      logConsole("Ошибка волны тотема: " + errorText(e));
    }
  }
  return { hit };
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

    // 4. Счётчик спасений на самом предмете и строка lore «Спасений: N».
    const heldNow = findHeldTotem(player);
    const saveInfo = heldNow
      ? updateSaveCounter(player, heldNow)
      : { count: undefined, storedOnItem: false };

    // 5. Волна от игрока: урон и отброс сущностям в радиусе 5 блоков,
    //    частицы по окружности радиуса 5 блоков и звук. Владельца не задевает.
    //    Если само спасение вызвано уроном волны, новая волна не запускается.
    const fromWave = info.fromWave === true || isWaveDamage(player.id);
    let waveInfo = { hit: 0 };
    if (fromWave) {
      waveHitAt.delete(player.id);
    } else {
      waveInfo = runTotemWave(player, player.location);
      playWaveVisuals(player, player.location);
    }

    logConsole(
      "Тотем сработал: " +
        describeCause(info.cause) +
        ", урон " +
        formatNumber(info.damage) +
        ", здоровье было " +
        formatNumber(info.health) +
        ", " +
        info.typeId +
        " (" +
        describeHand(info.hand) +
        "), здоровье " +
        C.SAFE_HEALTH +
        ", спасений " +
        (typeof saveInfo.count === "number" ? saveInfo.count : "?") +
        (fromWave ? ", волна от волны не запущена" : ", волна задела целей " + waveInfo.hit) +
        "." +
        teleportText
    );
  } catch (e) {
    reportError("срабатывание тотема", e, player);
  }
}

// ============================================================================
//  Приветствие при входе в мир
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
    ". Бесконечный тотем не расходуется и срабатывает при каждом смертельном ударе без перезарядки. Число спасений видно в описании тотема. Волна бьёт сущностей в радиусе 5 блоков. Тотем бессмертия расходуется как в ваниле.";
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
        fromWave: isWaveDamage(player.id),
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
        fromWave: isWaveDamage(player.id),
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
        fromWave: isWaveDamage(player.id),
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
  logConsole(
    "Не смертельный урон: " +
      (cause || "unknown") +
      ", урон " +
      formatNumber(damage) +
      ", здоровье " +
      formatNumber(health) +
      " — тотем не тронут."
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
  waveHitAt.delete(id);
  greeted.delete(id);
}
