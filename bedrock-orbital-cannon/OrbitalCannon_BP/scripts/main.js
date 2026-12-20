// ============================================================================
//  ORBITAL CANNON 1.0.0 — главный скрипт (Bedrock Script API)
// ----------------------------------------------------------------------------
//  Модули: @minecraft/server 1.17.0 и @minecraft/server-ui 1.3.0 (стабильные,
//  без экспериментов и Beta APIs).
//
//  Что делает:
//  • при входе пишет в чат и на экран, что аддон загружен, и выдаёт пульт,
//    если его нет в инвентаре (без дублей);
//  • по нажатию на пульт открывает меню: «Огонь» (координаты X, Y, Z и режим)
//    или «Отмена»;
//  • стреляет в трёх режимах: «Залп», «Сверхмощный», «Ковёр»;
//  • спавнит ТНТ порциями по 200 штук за тик, чтобы телефон не зависал;
//  • не спавнит вне загруженных чанков: дальнюю цель сначала загружает
//    командой tickingarea, ждёт и сообщает об этом в чат;
//  • держит паузу 30 секунд между выстрелами;
//  • если меню не открылось, всё доступно командами /scriptevent oc ...
// ============================================================================

import { world, system, ItemStack } from "@minecraft/server";
import { ActionFormData, ModalFormData, FormCancelationReason } from "@minecraft/server-ui";
import * as C from "./config.js";
import {
  normalizeMode,
  modeById,
  parseCoords,
  parseFireArgs,
  formatCoords,
  blockCenter,
  volleyLocation,
  carpetLocation,
  chunkKeyFor,
  cooldownTicksLeft,
  cooldownSecondsLeft,
  superTotalEquivalent,
  superExplosionLocation,
} from "./logic.js";

const S = {
  tick: 0,
  shot: null,
  cooldownUntil: 0,
  nextShotId: 1,
};

const greeted = new Set();
const menuOpenedAt = new Map();
let startupTicks = 0;

// ============================================================================
//  Вспомогательные функции
// ============================================================================

function broadcast(text) {
  try {
    world.sendMessage(C.CHAT_PREFIX + text);
  } catch (e) {
    // мир ещё не готов — пропускаем
  }
}

function reply(player, text) {
  if (player) {
    try {
      player.sendMessage(C.CHAT_PREFIX + text);
      return;
    } catch (e) {
      // игрок уже вышел — пишем в общий чат
    }
  }
  broadcast(text);
}

function overworld() {
  return world.getDimension(C.OVERWORLD_ID);
}

function isValidPlayer(player) {
  try {
    return !!player && player.isValid();
  } catch (e) {
    return false;
  }
}

function title(player, text, subtitle, stay) {
  try {
    player.onScreenDisplay.setTitle(text, {
      fadeInDuration: 5,
      stayDuration: stay || 55,
      fadeOutDuration: 10,
      subtitle: subtitle || "",
    });
  } catch (e) {
    // экран недоступен (например, игрок ещё грузится)
  }
}

function sleepTicks(ticks) {
  return new Promise((resolve) => {
    try {
      system.runTimeout(() => resolve(), ticks);
    } catch (e) {
      resolve();
    }
  });
}

// ============================================================================
//  Предмет «Пульт орбитальной пушки»
// ============================================================================

function makeRemoteItem() {
  try {
    const stack = new ItemStack(C.ITEM_ID, 1);
    stack.setLore(C.ITEM_LORE);
    stack.setDynamicProperty(C.ITEM_MARK, true);
    return stack;
  } catch (e) {
    // кастомный предмет не загрузился — берём ванильные часы
  }
  try {
    const stack = new ItemStack(C.FALLBACK_ITEM_ID, 1);
    stack.nameTag = C.FALLBACK_NAME;
    stack.setLore(C.ITEM_LORE);
    stack.setDynamicProperty(C.ITEM_MARK, true);
    return stack;
  } catch (e) {
    return undefined;
  }
}

function isRemoteItem(stack) {
  if (!stack) return false;
  try {
    if (stack.typeId === C.ITEM_ID) return true;
    if (stack.typeId !== C.FALLBACK_ITEM_ID) return false;
    if (stack.getDynamicProperty(C.ITEM_MARK) === true) return true;
    return stack.nameTag === C.FALLBACK_NAME;
  } catch (e) {
    return false;
  }
}

function getContainer(player) {
  try {
    const inv = player.getComponent("minecraft:inventory");
    return inv && inv.container ? inv.container : undefined;
  } catch (e) {
    return undefined;
  }
}

function hasRemote(player) {
  const container = getContainer(player);
  if (!container) return false;
  try {
    for (let i = 0; i < container.size; i++) {
      if (isRemoteItem(container.getItem(i))) return true;
    }
  } catch (e) {
    // пропускаем
  }
  return false;
}

// Возвращает: "given" | "already" | "full" | "error".
function giveRemote(player) {
  if (!isValidPlayer(player)) return "error";
  if (hasRemote(player)) return "already";
  const container = getContainer(player);
  if (!container) return "error";
  const item = makeRemoteItem();
  if (!item) return "error";
  try {
    const left = container.addItem(item);
    return left ? "full" : "given";
  } catch (e) {
    return "error";
  }
}

// ============================================================================
//  Приветствие при входе
// ============================================================================

function greetPlayer(player, allowGive) {
  if (!isValidPlayer(player)) return;
  const pid = player.id;
  if (greeted.has(pid)) return;
  greeted.add(pid);

  let result = "none";
  if (allowGive) result = giveRemote(player);
  else if (hasRemote(player)) result = "already";

  const lines = [];
  lines.push("§aАддон «Орбитальная пушка» " + C.ADDON_VERSION + " загружен и работает.");
  lines.push(
    "§7Пульт: нажми на «Пульт орбитальной пушки» в инвентаре (ПКМ на ПК или нажатие на телефоне) — откроется меню."
  );
  if (result === "given") {
    lines.push("§eПульт выдан в инвентарь.");
  } else if (result === "already") {
    lines.push("§eПульт уже у тебя в инвентаре.");
  } else if (result === "full") {
    lines.push("§cВ инвентаре нет места для пульта. Освободи слот и введи: §e/scriptevent oc give");
  } else if (result === "error") {
    lines.push("§cНе удалось выдать пульт. Введи в чате: §e/scriptevent oc give");
  } else {
    lines.push("§eПульт можно скрафтить из 1 блока земли или получить командой §e/scriptevent oc give");
  }
  lines.push("§7Режимы: §fЗалп §7(1000 ТНТ в одной точке), §fСверхмощный §7(цепочка взрывов по площади), §fКовёр §7(2000 ТНТ по кругу).");
  lines.push("§7Если меню не открылось, введи в чате: §e/scriptevent oc help");

  for (const line of lines) {
    try {
      player.sendMessage(C.CHAT_PREFIX + line);
    } catch (e) {
      // игрок уже вышел
    }
  }
  title(player, "§bОрбитальная пушка", "§eНажми на пульт — откроется меню", 70);
  try {
    player.playSound("note.pling", { volume: 1.0, pitch: 0.9 });
  } catch (e) {
    // звук недоступен — пропускаем
  }
}

// ============================================================================
//  Чанки и tickingarea
// ============================================================================

// В @minecraft/server 1.17.0 нет Dimension.isChunkLoaded, поэтому проверяем
// через getBlock: undefined или ошибка = чанк не загружен.
function isChunkLoadedAt(dim, x, y, z) {
  try {
    const checkY = Math.min(300, Math.max(-60, Math.floor(y)));
    const block = dim.getBlock({ x: Math.floor(x), y: checkY, z: Math.floor(z) });
    return !!block;
  } catch (e) {
    return false;
  }
}

// Один getBlock на чанк за тик вместо 200 проверок.
function makeChunkChecker(dim, y) {
  const cache = new Map();
  return (x, z) => {
    const key = chunkKeyFor(x, z);
    let loaded = cache.get(key);
    if (loaded === undefined) {
      const parts = key.split(",");
      const cx = Number(parts[0]);
      const cz = Number(parts[1]);
      loaded = isChunkLoadedAt(dim, cx * 16 + 8, y, cz * 16 + 8);
      cache.set(key, loaded);
    }
    return loaded;
  };
}

function requiredChunkPoints(shot) {
  const points = [{ x: shot.center.x, z: shot.center.z }];
  if (shot.mode === "carpet") {
    for (let i = 0; i < 8; i++) {
      const angle = (Math.PI * 2 * i) / 8;
      points.push({
        x: shot.center.x + Math.cos(angle) * C.CARPET_RADIUS,
        z: shot.center.z + Math.sin(angle) * C.CARPET_RADIUS,
      });
    }
  } else {
    const radius = shot.mode === "super" ? C.SUPER_EXPLOSION_RADIUS : 24;
    points.push(
      { x: shot.center.x + radius, z: shot.center.z },
      { x: shot.center.x - radius, z: shot.center.z },
      { x: shot.center.x, z: shot.center.z + radius },
      { x: shot.center.x, z: shot.center.z - radius }
    );
  }
  return points;
}

function allRequiredChunksLoaded(dim, shot) {
  for (const point of requiredChunkPoints(shot)) {
    if (!isChunkLoadedAt(dim, point.x, shot.block.y, point.z)) return false;
  }
  return true;
}

function removeTickingArea() {
  try {
    overworld().runCommand("tickingarea remove " + C.TICKING_AREA_NAME);
  } catch (e) {
    // команда недоступна или области ещё нет — пропускаем
  }
}

function addTickingArea(shot) {
  removeTickingArea();
  const y = Math.min(300, Math.max(-60, shot.block.y));
  const command =
    "tickingarea add circle " +
    shot.block.x +
    " " +
    y +
    " " +
    shot.block.z +
    " " +
    C.TICKING_AREA_RADIUS_CHUNKS +
    " " +
    C.TICKING_AREA_NAME;
  try {
    const result = overworld().runCommand(command);
    if (result && typeof result.successCount === "number" && result.successCount <= 0) return false;
    shot.hasTickingArea = true;
    return true;
  } catch (e) {
    // например, выключены читы или команда не выполнилась
    return false;
  }
}

function isUnloadedError(error) {
  const text = String(error && error.message ? error.message : error).toLowerCase();
  return text.indexOf("unloaded") >= 0 || text.indexOf("chunk") >= 0;
}

// ============================================================================
//  Статус и перезарядка
// ============================================================================

function cooldownLeft() {
  return cooldownTicksLeft(S.tick, S.cooldownUntil);
}

function cooldownSeconds() {
  return cooldownSecondsLeft(S.tick, S.cooldownUntil);
}

function statusLines(player) {
  const lines = [];
  lines.push("§7Версия: §f" + C.ADDON_VERSION);
  if (S.shot) {
    const mode = modeById(S.shot.mode);
    if (S.shot.phase === "preparing") {
      lines.push("§eПодготовка: загружаю чанк по координатам " + formatCoords(S.shot.raw.x, S.shot.raw.y, S.shot.raw.z) + "...");
    } else if (S.shot.phase === "super") {
      lines.push(
        "§eВыстрел «Сверхмощный»: взрывов осталось " +
          Math.max(0, S.shot.explosionsLeft) +
          " из " +
          C.SUPER_EXPLOSIONS +
          "."
      );
    } else if (S.shot.phase === "firing") {
      lines.push(
        "§eВыстрел «" + mode.name + "»: ТНТ " + S.shot.spawned + " из " + S.shot.total + "."
      );
    } else {
      lines.push("§7Остатки взрывов догорают, чанк ещё удерживается...");
    }
    if (cooldownLeft() > 0) lines.push("§7Перезарядка: ещё " + cooldownSeconds() + " сек.");
  } else if (cooldownLeft() > 0) {
    lines.push("§eПушка на перезарядке: осталось " + cooldownSeconds() + " сек.");
  } else {
    lines.push("§aПушка готова к выстрелу.");
  }
  lines.push("§7Пауза между выстрелами: " + C.COOLDOWN_SECONDS + " сек.");
  if (player && player.location) {
    lines.push(
      "§7Твои координаты: §f" +
        formatCoords(player.location.x, player.location.y, player.location.z)
    );
  }
  return lines;
}

// ============================================================================
//  Выстрел: подготовка, старт, порционный спавн, завершение
// ============================================================================

function requestShot(modeRaw, coords, player) {
  const modeId = normalizeMode(modeRaw);
  if (!modeId) {
    reply(
      player,
      "§cНеизвестный режим. Используй: volley (залп), super (сверхмощный), carpet (ковёр)."
    );
    return false;
  }
  const left = cooldownLeft();
  if (left > 0) {
    reply(player, "§cПушка на перезарядке. Осталось " + Math.ceil(left / 20) + " сек.");
    return false;
  }
  if (S.shot) {
    reply(player, "§cПушка уже стреляет. Дождись окончания текущего выстрела.");
    return false;
  }

  const placed = blockCenter(coords);
  const shot = {
    id: S.nextShotId++,
    mode: modeId,
    raw: { x: coords.x, y: coords.y, z: coords.z },
    block: placed.block,
    center: placed.center,
    shooter: player,
    phase: "preparing",
    readyAt: S.tick + 1,
    preloadAttempts: 0,
    preloadAnnounced: false,
    hasTickingArea: false,
    total: modeId === "carpet" ? C.CARPET_COUNT : C.VOLLEY_COUNT,
    spawned: 0,
    failed: 0,
    startedTick: null,
    cleanupAt: 0,
    aborted: false,
    finished: false,
    // «Сверхмощный»
    tntSpawned: 0,
    tntTries: 0,
    explosionsLeft: 0,
    explosionsDone: 0,
    failedExplosions: 0,
    nextExplosionTick: 0,
  };

  S.shot = shot;
  const dim = overworld();
  const alreadyLoaded = allRequiredChunksLoaded(dim, shot);
  const areaAdded = addTickingArea(shot);

  if (areaAdded) {
    shot.preloadAttempts = 1;
    shot.readyAt = S.tick + C.PRELOAD_WAIT_TICKS;
    if (!alreadyLoaded) {
      shot.preloadAnnounced = true;
      reply(
        shot.shooter,
        "§eЦель далеко: загружаю чанк вокруг " +
          formatCoords(shot.raw.x, shot.raw.y, shot.raw.z) +
          ". Подожди " +
          C.PRELOAD_WAIT_TICKS / 20 +
          " сек."
      );
    }
    return true;
  }

  if (alreadyLoaded) {
    // Чанк уже загружен, но tickingarea недоступна (например, выключены читы).
    // Стреляем без удержания чанка, но перед каждым спавном всё равно проверяем.
    shot.readyAt = S.tick + 1;
    return true;
  }

  // Цель далеко, а загрузить чанк не удалось: не спавним вне загруженных чанков.
  S.shot = null;
  reply(
    player,
    "§cЧанк по координатам " +
      formatCoords(shot.raw.x, shot.raw.y, shot.raw.z) +
      " не загружен, и загрузить его не удалось (нужны читы/права оператора). Выстрел отменён. Подойди ближе или включи читы в настройках мира."
  );
  return false;
}

function abortBeforeFire(shot, reason) {
  if (S.shot !== shot) return;
  removeTickingArea();
  S.shot = null;
  reply(
    shot.shooter,
    "§cВыстрел отменён: " +
      reason +
      " Спавн вне загруженных чанков запрещён. Подойди ближе или включи читы в настройках мира."
  );
}

function tickPreparing(shot) {
  if (S.tick < shot.readyAt) return;
  const dim = overworld();
  if (allRequiredChunksLoaded(dim, shot)) {
    startFiring(shot);
    return;
  }
  shot.preloadAttempts++;
  if (shot.preloadAttempts >= C.PRELOAD_ATTEMPTS) {
    abortBeforeFire(shot, "чанк так и не загрузился.");
    return;
  }
  if (!addTickingArea(shot)) {
    abortBeforeFire(shot, "команду tickingarea выполнить не удалось.");
    return;
  }
  shot.readyAt = S.tick + C.PRELOAD_WAIT_TICKS;
  if (!shot.preloadAnnounced) {
    shot.preloadAnnounced = true;
    reply(
      shot.shooter,
      "§eЦель далеко: загружаю чанк вокруг " +
        formatCoords(shot.raw.x, shot.raw.y, shot.raw.z) +
        ". Подожди " +
        C.PRELOAD_WAIT_TICKS / 20 +
        " сек."
    );
  }
}

function announceShot(shot) {
  const mode = modeById(shot.mode);
  const coords = formatCoords(shot.raw.x, shot.raw.y, shot.raw.z);
  broadcast(
    "§cВыстрел! §eРежим «" + mode.name + "»§7, координаты §f" + coords + "§7. " + mode.short
  );

  for (const player of world.getAllPlayers()) {
    title(
      player,
      "§c☄ ОРБИТАЛЬНЫЙ УДАР",
      "§e«" + mode.name + "» §7| §f" + coords,
      70
    );
    try {
      player.playSound(C.SHOT_SOUND, { volume: C.SHOT_SOUND_VOLUME, pitch: C.SHOT_SOUND_PITCH });
    } catch (e) {
      // звук недоступен — пропускаем
    }
  }
  try {
    overworld().playSound(C.SHOT_SOUND, shot.center, { volume: C.SHOT_SOUND_VOLUME, pitch: 0.45 });
  } catch (e) {
    // позиционный звук не критичен
  }
  try {
    overworld().spawnParticle("minecraft:huge_explosion_emitter", shot.center);
  } catch (e) {
    // частица не критична
  }
}

function trySpawnSuperTnt(shot) {
  const dim = overworld();
  if (!isChunkLoadedAt(dim, shot.center.x, shot.center.y, shot.center.z)) return false;
  shot.tntTries++;
  try {
    const entity = dim.spawnEntity("minecraft:tnt", shot.center);
    if (entity) {
      shot.tntSpawned = 1;
      return true;
    }
  } catch (e) {
    if (isUnloadedError(e)) {
      abortActiveShot(shot, "чанк выгрузился");
    }
  }
  return false;
}

function startFiring(shot) {
  shot.phase = shot.mode === "super" ? "super" : "firing";
  shot.startedTick = S.tick;
  S.cooldownUntil = S.tick + C.COOLDOWN_SECONDS * 20;
  shot.cleanupAt = S.tick + C.CLEANUP_TICKS;
  announceShot(shot);

  if (shot.mode === "super") {
    shot.explosionsLeft = C.SUPER_EXPLOSIONS;
    shot.nextExplosionTick = S.tick + C.SUPER_START_DELAY_TICKS;
    // Один зажжённый ТНТ: в Bedrock сущность minecraft:tnt уже с зажжённым
    // фитилём (fuse_lit: true, 4 секунды), поэтому triggerEvent не нужен.
    trySpawnSuperTnt(shot);
  }
}

function finishFiring(shot) {
  if (shot.finished) return;
  shot.finished = true;
  const mode = modeById(shot.mode);
  if (shot.mode === "super") {
    let text =
      "§aРежим «Сверхмощный»: " +
      shot.tntSpawned +
      " ТНТ и " +
      shot.explosionsDone +
      " взрывов радиусом " +
      C.SUPER_EXPLOSION_RADIUS +
      " (около " +
      Math.round(superTotalEquivalent()) +
      " обычных ТНТ).";
    if (shot.failedExplosions > 0) text += " §cНе удалось взрывов: " + shot.failedExplosions + ".";
    broadcast(text);
  } else {
    let text =
      "§aРежим «" +
      mode.name +
      "»: готово, ТНТ " +
      shot.spawned +
      " из " +
      shot.total +
      ".";
    if (shot.failed > 0) text += " §cНе удалось заспавнить: " + shot.failed + ".";
    broadcast(text);
  }
  shot.phase = "cleanup";
  shot.cleanupAt = Math.max(shot.cleanupAt, S.tick + 60);
}

function abortActiveShot(shot, reason) {
  if (!shot || shot.finished || shot.phase === "cleanup") return;
  shot.aborted = true;
  shot.finished = true;
  broadcast(
    "§cВыстрел прерван: " +
      reason +
      ". Успело появиться: " +
      shot.spawned +
      " ТНТ. Повторный выстрел — после перезарядки."
  );
  shot.phase = "cleanup";
  shot.cleanupAt = S.tick + C.ABORT_CLEANUP_TICKS;
}

function tickFiring(shot) {
  const dim = overworld();

  if (shot.phase === "firing") {
    const checker = makeChunkChecker(dim, shot.block.y);
    let attempts = Math.min(C.BATCH_SIZE, shot.total - shot.spawned - shot.failed);
    for (let i = 0; i < attempts; i++) {
      const location =
        shot.mode === "carpet"
          ? carpetLocation(shot.center, C.CARPET_RADIUS, C.CARPET_DROP_HEIGHT)
          : volleyLocation(shot.center);
      if (!checker(location.x, location.z)) {
        abortActiveShot(shot, "чанк выгрузился");
        return;
      }
      try {
        const entity = dim.spawnEntity("minecraft:tnt", location);
        if (entity) shot.spawned++;
        else shot.failed++;
      } catch (e) {
        if (isUnloadedError(e)) {
          abortActiveShot(shot, "чанк выгрузился");
          return;
        }
        shot.failed++;
      }
    }
    if (shot.spawned + shot.failed >= shot.total) finishFiring(shot);
    return;
  }

  if (shot.phase === "super") {
    if (!shot.tntSpawned && shot.tntTries < 3 && S.tick < shot.nextExplosionTick) {
      if (!isChunkLoadedAt(dim, shot.center.x, shot.center.y, shot.center.z)) {
        abortActiveShot(shot, "чанк выгрузился");
        return;
      }
      trySpawnSuperTnt(shot);
      if (shot.phase === "cleanup") return;
    }

    if (S.tick >= shot.nextExplosionTick && shot.explosionsLeft > 0) {
      if (!isChunkLoadedAt(dim, shot.center.x, shot.center.y, shot.center.z)) {
        abortActiveShot(shot, "чанк выгрузился");
        return;
      }
      const explosionIndex = shot.explosionsDone + shot.failedExplosions;
      const explosionLocation = superExplosionLocation(
        shot.center,
        explosionIndex,
        C.SUPER_EXPLOSIONS,
        C.SUPER_CRATER_RADIUS
      );
      try {
        const ok = dim.createExplosion(explosionLocation, C.SUPER_EXPLOSION_RADIUS, {
          breaksBlocks: true,
          causesFire: false,
        });
        if (ok === false) shot.failedExplosions++;
        else shot.explosionsDone++;
      } catch (e) {
        if (isUnloadedError(e)) {
          abortActiveShot(shot, "чанк выгрузился");
          return;
        }
        shot.failedExplosions++;
      }
      shot.explosionsLeft--;
      shot.nextExplosionTick = S.tick + C.SUPER_INTERVAL_TICKS;
    }

    if (shot.explosionsLeft <= 0) finishFiring(shot);
  }
}

function tickCleanup(shot) {
  if (S.tick < shot.cleanupAt) return;
  removeTickingArea();
  if (S.shot === shot) S.shot = null;
}

// ============================================================================
//  Меню (формы @minecraft/server-ui)
// ============================================================================

async function askForm(player, buildForm) {
  for (let attempt = 0; attempt < 4; attempt++) {
    if (!isValidPlayer(player)) return undefined;
    try {
      const response = await buildForm().show(player);
      if (response.canceled) {
        if (response.cancelationReason === FormCancelationReason.UserBusy) {
          await sleepTicks(20);
          continue;
        }
        return undefined;
      }
      return response;
    } catch (e) {
      console.warn("[OrbitalCannon] form error: " + e);
      return null;
    }
  }
  return undefined;
}

async function showMenu(player) {
  if (!isValidPlayer(player)) return;
  const actions = [];
  const resp = await askForm(player, () => {
    actions.length = 0;
    const form = new ActionFormData();
    form.title("§bОрбитальная пушка");
    form.body(
      statusLines(player).join("\n") +
        "\n\n§7Режимы: §fЗалп §7(1000 ТНТ в одной точке), §fСверхмощный §7(цепочка взрывов по площади), §fКовёр §7(2000 ТНТ по кругу радиусом " +
        C.CARPET_RADIUS +
        ")."
    );
    form.button("§c☄ Огонь\n§7Ввести координаты и выбрать режим");
    actions.push("fire");
    form.button("§7Отмена\n§7Закрыть меню");
    actions.push("cancel");
    form.button("§bСтатус");
    actions.push("status");
    form.button("§bСправка и команды");
    actions.push("help");
    return form;
  });

  if (resp === null) {
    reply(player, "§cМеню не открылось. Используй команды в чате: §e/scriptevent oc help");
    return;
  }
  if (!resp || resp.selection === undefined) return;
  const action = actions[resp.selection];
  if (action === "fire") {
    await showFireMenu(player);
  } else if (action === "status") {
    for (const line of statusLines(player)) reply(player, line);
  } else if (action === "help") {
    sendHelp(player);
  }
  // action === "cancel": меню просто закрывается
}

async function showFireMenu(player) {
  if (!isValidPlayer(player)) return;
  const left = cooldownLeft();
  if (left > 0) {
    reply(player, "§cПушка на перезарядке. Осталось " + Math.ceil(left / 20) + " сек.");
    return;
  }
  if (S.shot) {
    reply(player, "§cПушка уже стреляет. Дождись окончания текущего выстрела.");
    return;
  }

  const loc = player.location || { x: 0, y: 64, z: 0 };
  const defX = String(Math.floor(loc.x));
  const defY = String(Math.min(C.MAX_Y, Math.max(C.MIN_Y, Math.floor(loc.y))));
  const defZ = String(Math.floor(loc.z));
  const options = C.MODES.map((mode) => mode.label || (mode.name + " — " + mode.short));

  const resp = await askForm(player, () => {
    const form = new ModalFormData();
    form.title("§bОрбитальная пушка — огонь");
    form.textField("X (число, можно отрицательное)", "0", defX);
    form.textField("Y (высота, от " + C.MIN_Y + " до " + C.MAX_Y + ")", "64", defY);
    form.textField("Z (число, можно отрицательное)", "0", defZ);
    form.dropdown("Режим обстрела", options, 0);
    form.submitButton("Огонь");
    return form;
  });

  if (resp === null) {
    reply(player, "§cМеню не открылось. Используй команду: §e/scriptevent oc fire <режим> <x> <y> <z>");
    return;
  }
  if (!resp || !resp.formValues) return;
  const values = resp.formValues;
  const parsed = parseCoords(values[0], values[1], values[2]);
  if (!parsed.ok) {
    reply(player, "§cНеверные координаты: " + parsed.error + " Меню можно открыть снова.");
    return;
  }
  let index = Number(values[3]);
  if (!Number.isInteger(index) || index < 0 || index >= C.MODES.length) index = 0;
  requestShot(C.MODES[index].id, parsed.coords, player);
}

function sendHelp(player) {
  const lines = [
    "§eОрбитальная пушка " + C.ADDON_VERSION + " — как пользоваться:",
    "§7Пульт лежит в инвентаре. Нажми на него (ПКМ на ПК или нажатие на телефоне) — откроется меню.",
    "§7В меню нажми «Огонь», введи X, Y, Z (можно отрицательные) и выбери режим. «Отмена» закрывает меню.",
    "§eЗалп §7— 1000 зажжённых ТНТ появляются в одном блоке по координатам.",
    "§eСверхмощный §7— один ТНТ и " + C.SUPER_EXPLOSIONS + " скриптовых взрывов радиусом " + C.SUPER_EXPLOSION_RADIUS + " по площади (около " + Math.round(superTotalEquivalent()) + " обычных ТНТ): самый сильный режим и воронка.",
    "§eКовёр §7— 2000 зажжённых ТНТ падают по кругу радиусом " + C.CARPET_RADIUS + " блока вокруг координат.",
    "§7ТНТ появляются порциями по " + C.BATCH_SIZE + " за тик. Пауза между выстрелами — " + C.COOLDOWN_SECONDS + " сек.",
    "§7Дальние координаты: пушка сама загружает чанк через tickingarea и пишет об этом в чат. Нужны читы/права оператора.",
    "§7Если меню не открылось, вводи команды в чат:",
    "§e/scriptevent oc help §7— эта справка",
    "§e/scriptevent oc status §7— статус, перезарядка и координаты",
    "§e/scriptevent oc give §7— выдать пульт",
    "§e/scriptevent oc fire <режим> <x> <y> <z> §7— выстрел",
    "§7Примеры: §e/scriptevent oc fire volley 100 64 -200",
    "§7Режимы в команде: §evolley §7(залп), §esuper §7(сверхмощный), §ecarpet §7(ковёр).",
  ];
  for (const line of lines) reply(player, line);
}

// ============================================================================
//  Команды /scriptevent oc ...
// ============================================================================

const CMD_ALIASES = {
  help: "help",
  "?": "help",
  помощь: "help",
  справка: "help",
  status: "status",
  статус: "status",
  give: "give",
  выдать: "give",
  пульт: "give",
  menu: "menu",
  меню: "menu",
  fire: "fire",
  огонь: "fire",
  выстрел: "fire",
  выстрелить: "fire",
};

function handleCommand(rawCmd, rawArg, player) {
  const key = String(rawCmd || "").trim().toLowerCase();
  const cmd = CMD_ALIASES[key];
  if (!cmd) {
    reply(player, "§cНеизвестная команда «" + key + "». Введи: §e/scriptevent oc help");
    return;
  }
  if (cmd === "help") {
    sendHelp(player);
  } else if (cmd === "status") {
    for (const line of statusLines(player)) reply(player, line);
  } else if (cmd === "give") {
    if (!player) {
      reply(player, "§cПульт может получить только игрок.");
      return;
    }
    const result = giveRemote(player);
    if (result === "given") reply(player, "§aПульт выдан в инвентарь.");
    else if (result === "already") reply(player, "§7Пульт уже у тебя в инвентаре.");
    else if (result === "full") reply(player, "§cВ инвентаре нет свободного места для пульта.");
    else reply(player, "§cНе удалось выдать пульт.");
  } else if (cmd === "menu") {
    if (!player) {
      reply(player, "§cМеню может открыть только игрок.");
      return;
    }
    showMenu(player);
  } else if (cmd === "fire") {
    const parts = String(rawArg || "").trim().split(/\s+/).filter(Boolean);
    const parsed = parseFireArgs(parts);
    if (!parsed.ok) {
      reply(player, "§c" + parsed.error);
      return;
    }
    requestShot(parsed.mode, parsed.coords, player);
  }
}

system.afterEvents.scriptEventReceive.subscribe((ev) => {
  try {
    const id = String(ev.id || "").toLowerCase();
    const player =
      ev.sourceEntity && ev.sourceEntity.typeId === "minecraft:player" ? ev.sourceEntity : undefined;
    if (id === "oc") {
      const raw = String(ev.message || "").trim();
      const parts = raw.split(/\s+/).filter(Boolean);
      handleCommand(parts[0] || "help", parts.slice(1).join(" "), player);
    } else if (id.indexOf("oc:") === 0) {
      handleCommand(id.slice(3), String(ev.message || "").trim(), player);
    }
  } catch (e) {
    console.warn("[OrbitalCannon] command: " + e);
  }
});

// ============================================================================
//  События: вход игрока, использование пульта
// ============================================================================

world.afterEvents.playerSpawn.subscribe((ev) => {
  const player = ev.player;
  if (!player) return;
  const allowGive = ev.initialSpawn !== false;
  // Небольшая задержка: экран и инвентарь игрока готовы после загрузки.
  system.runTimeout(() => {
    try {
      greetPlayer(player, allowGive);
    } catch (e) {
      console.warn("[OrbitalCannon] greet: " + e);
    }
  }, 20);
});

world.afterEvents.playerLeave.subscribe((ev) => {
  try {
    greeted.delete(ev.playerId);
    menuOpenedAt.delete(ev.playerId);
  } catch (e) {
    // пропускаем
  }
});

function remoteUse(player) {
  if (!isValidPlayer(player)) return;
  const now = S.tick;
  const last = menuOpenedAt.get(player.id);
  if (last !== undefined && now - last < 10) return; // двойное событие: itemUse + itemUseOn
  menuOpenedAt.set(player.id, now);
  showMenu(player);
}

// ПКМ / «использовать» по воздуху.
world.afterEvents.itemUse.subscribe((ev) => {
  try {
    if (!ev.source || !isRemoteItem(ev.itemStack)) return;
    const player = ev.source;
    system.run(() => remoteUse(player));
  } catch (e) {
    // пропускаем
  }
});

// Нажатие пультом по блоку (на телефоне бывает вместо itemUse).
world.afterEvents.itemUseOn.subscribe((ev) => {
  try {
    if (!ev.source || !isRemoteItem(ev.itemStack)) return;
    const player = ev.source;
    system.run(() => remoteUse(player));
  } catch (e) {
    // пропускаем
  }
});

// ============================================================================
//  Главный цикл (20 тиков = 1 секунда)
// ============================================================================

system.runInterval(() => {
  S.tick++;
  startupTicks++;
  try {
    // Если игрок уже был в мире в момент загрузки скрипта — приветствуем его.
    if (startupTicks === 40) {
      for (const player of world.getAllPlayers()) greetPlayer(player, true);
    }
    const shot = S.shot;
    if (!shot) return;
    if (shot.phase === "preparing") tickPreparing(shot);
    else if (shot.phase === "cleanup") tickCleanup(shot);
    else tickFiring(shot);
  } catch (e) {
    console.warn("[OrbitalCannon] main: " + e);
  }
}, 1);

console.log("[OrbitalCannon] loaded " + C.ADDON_VERSION + ": " + C.MODES.map((m) => m.id).join(", "));
