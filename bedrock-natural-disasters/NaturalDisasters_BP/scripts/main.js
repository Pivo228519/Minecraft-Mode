// ============================================================================
//  NATURAL DISASTERS 2.0 — главный скрипт (Bedrock Script API)
// ----------------------------------------------------------------------------
//  Модули: @minecraft/server 1.17.0 и @minecraft/server-ui 1.3.0 (стабильные,
//  без экспериментов и Beta APIs).
//
//  Что делает:
//  • при входе игрока пишет в чат и на экран, что аддон загружен и работает;
//  • выдаёт игроку предмет «Пульт бедствий» (nd:disaster_remote);
//  • по нажатию на пульт открывает меню: ручной запуск любого бедствия,
//    включение/выключение аддона и бедствий, статус, сброс настроек;
//  • настройки из меню сохраняются в мире (dynamic properties) и действуют
//    сразу, без правки config.js;
//  • если меню не открылось, всё то же доступно командами /scriptevent nd ...
//  • раз в несколько игровых дней запускает случайное бедствие (торнадо,
//    циклон, сильную грозу, метеоритный дождь или землетрясение).
//
//  Все числа и параметры силы — в файле config.js рядом с этим файлом.
// ============================================================================

import { world, system, WeatherType, ItemStack, BlockPermutation } from "@minecraft/server";
import { ActionFormData, ModalFormData, FormCancelationReason } from "@minecraft/server-ui";
import * as C from "./config.js";

const TAU = Math.PI * 2;
const OVERWORLD = "minecraft:overworld";

let ndErrorCount = 0;
function ndError(context, e) {
  let text = "";
  try {
    text = e && (e.stack || e.message) ? String(e.stack || e.message) : String(e);
  } catch (err) {
    text = String(err);
  }
  console.warn("[NaturalDisasters] " + context + ": " + text);
  if (ndErrorCount < 25) {
    ndErrorCount++;
    try {
      world.sendMessage(C.CHAT_PREFIX + "§cND error (" + context + "): " + text.slice(0, 150));
    } catch (err) {
      // чат ещё не готов — пропускаем
    }
  }
}

// ============================================================================
//  Вспомогательные функции
// ============================================================================

function rand(min, max) {
  return min + Math.random() * (max - min);
}

function randInt(min, max) {
  return Math.floor(rand(min, max + 1));
}

function clamp(v, a, b) {
  return v < a ? a : v > b ? b : v;
}

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function msg(text) {
  try {
    world.sendMessage(C.CHAT_PREFIX + text);
  } catch (e) {
    // мир ещё не готов — пропускаем
  }
}

// Ответ игроку (или всем, если игрока нет).
function reply(player, text) {
  if (player) {
    try {
      player.sendMessage(C.CHAT_PREFIX + text);
      return;
    } catch (e) {
      // игрок уже вышел — пишем в общий чат
    }
  }
  msg(text);
}

function overworld() {
  return world.getDimension(OVERWORLD);
}

function overworldPlayers() {
  try {
    return world.getAllPlayers().filter((p) => p.dimension.id === OVERWORLD);
  } catch (e) {
    return [];
  }
}

function isValidPlayer(player) {
  try {
    return !!player && player.isValid();
  } catch (e) {
    return false;
  }
}

// В креативе и наблюдателе игрока не толкаем и не бьём.
function canBeHurt(player) {
  try {
    const mode = player.getGameMode();
    return mode !== "creative" && mode !== "spectator";
  } catch (e) {
    return true;
  }
}

function title(player, text, subtitle, stay) {
  try {
    player.onScreenDisplay.setTitle(text, {
      fadeInDuration: 5,
      stayDuration: stay || 50,
      fadeOutDuration: 10,
      subtitle: subtitle || "",
    });
  } catch (e) {
    // экран недоступен (например, игрок ещё грузится)
  }
}

function actionbar(player, text) {
  try {
    player.onScreenDisplay.setActionBar(text);
  } catch (e) {
    // пропускаем
  }
}

let particleErrorCount = 0;
function particle(dim, name, loc) {
  try {
    dim.spawnParticle(name, loc);
  } catch (e) {
    if (particleErrorCount < 5) {
      particleErrorCount++;
      ndError("particle " + name, e);
    }
  }
}

function sound(id, loc, volume, pitch) {
  try {
    world.playSound(id, loc, { volume: volume, pitch: pitch });
  } catch (e) {
    // звук недоступен — пропускаем
  }
}

function safeBlock(dim, x, y, z) {
  try {
    return dim.getBlock({ x: Math.floor(x), y: Math.floor(y), z: Math.floor(z) });
  } catch (e) {
    return undefined;
  }
}

// Y самого верхнего блока в колонке (или undefined, если чанк не загружен).
function topY(dim, x, z) {
  try {
    const b = dim.getTopmostBlock({ x: Math.floor(x), z: Math.floor(z) });
    return b ? b.y : undefined;
  } catch (e) {
    return undefined;
  }
}

function setWeather(type, ticks) {
  try {
    overworld().setWeather(type, ticks);
  } catch (e) {
    // погода недоступна — пропускаем
  }
}

function clearWeather() {
  setWeather(WeatherType.Clear, 6000);
}

// Толчок сущности: игрока — через applyKnockback, остальных — через applyImpulse.
// dx, dz, up — добавка к скорости за один вызов (блоков за тик).
function pushEntity(entity, dx, dz, up) {
  const h = Math.sqrt(dx * dx + dz * dz);
  try {
    if (entity.typeId === "minecraft:player") {
      entity.applyKnockback(h > 0.0001 ? dx / h : 0, h > 0.0001 ? dz / h : 0, h, up);
    } else {
      entity.applyImpulse({ x: dx, y: up, z: dz });
    }
  } catch (e) {
    // сущность уже исчезла или её нельзя толкнуть
  }
}

// Пауза в тиках для async-меню (возврат к следующей попытке показа формы).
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
//  Какие блоки ломает каждое бедствие
// ============================================================================

const PLANT_IDS = new Set([
  "minecraft:grass",
  "minecraft:short_grass",
  "minecraft:tall_grass",
  "minecraft:fern",
  "minecraft:large_fern",
  "minecraft:dandelion",
  "minecraft:poppy",
  "minecraft:blue_orchid",
  "minecraft:allium",
  "minecraft:azure_bluet",
  "minecraft:red_tulip",
  "minecraft:orange_tulip",
  "minecraft:white_tulip",
  "minecraft:pink_tulip",
  "minecraft:oxeye_daisy",
  "minecraft:cornflower",
  "minecraft:lily_of_the_valley",
  "minecraft:sunflower",
  "minecraft:lilac",
  "minecraft:rose_bush",
  "minecraft:peony",
  "minecraft:torchflower",
  "minecraft:pitcher_plant",
  "minecraft:pink_petals",
  "minecraft:wildflowers",
  "minecraft:leaf_litter",
  "minecraft:bush",
  "minecraft:short_dry_grass",
  "minecraft:tall_dry_grass",
  "minecraft:dead_bush",
  "minecraft:deadbush",
  "minecraft:mangrove_propagule",
  "minecraft:sweet_berry_bush",
  "minecraft:wheat",
  "minecraft:carrots",
  "minecraft:potatoes",
  "minecraft:beetroots",
  "minecraft:melon_stem",
  "minecraft:pumpkin_stem",
  "minecraft:bamboo",
  "minecraft:bamboo_sapling",
  "minecraft:vine",
  "minecraft:glow_lichen",
  "minecraft:brown_mushroom",
  "minecraft:red_mushroom",
  "minecraft:cactus",
]);

const SOFT_IDS = new Set([
  "minecraft:sand",
  "minecraft:red_sand",
  "minecraft:gravel",
  "minecraft:snow",
  "minecraft:snow_layer",
  "minecraft:powder_snow",
  "minecraft:pumpkin",
  "minecraft:carved_pumpkin",
  "minecraft:lit_pumpkin",
  "minecraft:melon_block",
  "minecraft:hay_block",
  "minecraft:dried_kelp_block",
]);

const GROUND_IDS = new Set([
  "minecraft:stone",
  "minecraft:cobblestone",
  "minecraft:mossy_cobblestone",
  "minecraft:deepslate",
  "minecraft:cobbled_deepslate",
  "minecraft:dirt",
  "minecraft:coarse_dirt",
  "minecraft:grass_block",
  "minecraft:mycelium",
  "minecraft:podzol",
  "minecraft:sand",
  "minecraft:red_sand",
  "minecraft:gravel",
  "minecraft:sandstone",
  "minecraft:red_sandstone",
  "minecraft:tuff",
  "minecraft:granite",
  "minecraft:diorite",
  "minecraft:andesite",
  "minecraft:clay",
  "minecraft:mud",
  "minecraft:snow_layer",
  "minecraft:snow",
]);

function isLeaf(id) {
  return id.endsWith("_leaves");
}

function isPlant(id) {
  return PLANT_IDS.has(id) || id.endsWith("_sapling");
}

function isWood(id) {
  return (
    id.endsWith("_log") ||
    id.endsWith("_wood") ||
    id.endsWith("_planks") ||
    id.endsWith("_fence") ||
    id.endsWith("_fence_gate") ||
    id.endsWith("_door") ||
    id.endsWith("_trapdoor") ||
    id.endsWith("_stem") ||
    id.endsWith("_hyphae") ||
    id === "minecraft:crafting_table" ||
    id === "minecraft:bookshelf"
  );
}

// Торнадо: листва, трава и цветы, дерево, песок, гравий, снег.
function isTornadoBreakable(id) {
  return isLeaf(id) || isPlant(id) || isWood(id) || SOFT_IDS.has(id);
}

// Циклон: только листва, трава, цветы и саженцы.
function isCycloneBreakable(id) {
  return isLeaf(id) || isPlant(id);
}

// Землетрясение: верхний слой земли и камня.
function isQuakeBreakable(id) {
  return GROUND_IDS.has(id);
}

// ============================================================================
//  Настройки, изменяемые в игре (dynamic properties мира)
// ============================================================================

const SETTING_KEYS = {
  enabled: "nd:set:enabled",
  tornado: "nd:set:tornado",
  cyclone: "nd:set:cyclone",
  thunderstorm: "nd:set:thunderstorm",
  squall: "nd:set:squall",
  supercell: "nd:set:supercell",
};

const SETTING_DEFAULTS = {
  enabled: C.MOD_ENABLED,
  tornado: C.TORNADO_ENABLED,
  cyclone: C.CYCLONE_ENABLED,
  thunderstorm: C.THUNDERSTORM_ENABLED,
  squall: C.SQUALL_ENABLED,
  supercell: C.SUPERCELL_ENABLED,
};

function readSetting(key) {
  try {
    const value = world.getDynamicProperty(SETTING_KEYS[key]);
    if (typeof value === "boolean") return value;
  } catch (e) {
    // настройка недоступна — берём значение из config.js
  }
  return !!SETTING_DEFAULTS[key];
}

function writeSetting(key, value) {
  try {
    world.setDynamicProperty(SETTING_KEYS[key], !!value);
  } catch (e) {
    console.warn("[NaturalDisasters] не удалось сохранить настройку " + key + ": " + e);
  }
}

function clearSettings() {
  for (const key of Object.keys(SETTING_KEYS)) {
    try {
      world.setDynamicProperty(SETTING_KEYS[key], undefined);
    } catch (e) {
      // пропускаем
    }
  }
}

function modEnabled() {
  return readSetting("enabled");
}

function isEnabled(id) {
  if (id === "enabled") return modEnabled();
  return readSetting(id);
}

// ============================================================================
//  Состояние аддона
// ============================================================================

const S = {
  tick: 0,
  atmosphere: {
    humidity: 0.5,
    temperature: 20,
    pressure: 1013,
    instability: 0,
    windDir: 0,
    windSpeed: 0.1,
    pressureHistory: [],
  },
  state: "idle", // "idle" | "warning" | "active"
  current: null, // id активного бедствия
  timer: 0, // тиков до конца предупреждения или бедствия
  nextTick: null, // тик, когда случится следующее автоматическое бедствие
  tornadoes: [],
  cyclone: null,
  meteor: null,
  quake: null,
  storms: [],
  fronts: [],
  nextStormTick: null,
  nextFrontTick: null,
  nextCycloneTick: null,
  windGustTick: 0,
  precipTick: 0,
  cloudTick: 0,
  groundTick: 0,
};

function firstDelayTicks() {
  return Math.max(0, Math.round(C.FIRST_DELAY_MINUTES * 60)) * 20;
}

function nextDelayTicks() {
  if (S.nextTick === null) return null;
  return Math.max(0, S.nextTick - S.tick);
}

function pluralDays(n) {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return "день";
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return "дня";
  return "дней";
}

function formatDelay(ticks) {
  if (ticks <= 0) return "меньше минуты";
  if (ticks < 24000) return Math.max(1, Math.ceil(ticks / 1200)) + " мин.";
  const days = Math.max(1, Math.round(ticks / 24000));
  return days + " " + pluralDays(days);
}

// ============================================================================
//  ТОРНАДО
// ============================================================================

function compassDir(dx, dz) {
  if (Math.abs(dx) < Math.abs(dz) * 0.4) return dz < 0 ? "к северу" : "к югу";
  if (Math.abs(dz) < Math.abs(dx) * 0.4) return dx > 0 ? "к востоку" : "к западу";
  return (dz < 0 ? "к северо-" : "к юго-") + (dx > 0 ? "востоку" : "западу");
}

function chooseTornadoClass() {
  // EF0..EF5: слабые чаще, сильные редко.
  const r = Math.random();
  if (r < 0.34) return 0;
  if (r < 0.58) return 1;
  if (r < 0.76) return 2;
  if (r < 0.88) return 3;
  if (r < 0.97) return 4;
  return 5;
}

// windAngle — направление ветра при зарождении; торнадо идёт по нему, а не к игроку.
function makeTornado(preferred, cx, cz, windAngle) {
  const dim = overworld();
  const players = overworldPlayers();
  let baseX = 0;
  let baseZ = 0;
  let baseY = 64;
  if (cx === undefined || cz === undefined) {
    if (players.length === 0) return null;
    const p = preferred && players.indexOf(preferred) >= 0 ? preferred : pick(players);
    baseX = p.location.x;
    baseZ = p.location.z;
    baseY = p.location.y;
  } else {
    baseX = cx;
    baseZ = cz;
  }
  const ef = chooseTornadoClass();
  const angle = Math.random() * TAU;
  const spawnRadius = cx === undefined ? C.TORNADO_START_DISTANCE : rand(4, C.CYCLONE_TORNADO_SPAWN_RADIUS || 12);
  const x = Math.floor(baseX + Math.sin(angle) * spawnRadius);
  const z = Math.floor(baseZ + Math.cos(angle) * spawnRadius);
  const gy = topY(dim, x, z);
  const wind = windAngle === undefined ? S.atmosphere.windDir + (Math.random() - 0.5) * 0.8 : windAngle;
  return {
    x: x + 0.5,
    z: z + 0.5,
    y: (gy === undefined ? baseY : gy) + 1,
    // идёт по ветру при зарождении, а не к игроку
    angle: wind,
    life: 0,
    ef: ef,
    speed: 0.22 + ef * 0.07,
    radius: Math.max(2, C.TORNADO_RADIUS * (0.55 + ef * 0.22)),
    strength: 0.7 + ef * 0.18,
    meander: (Math.random() - 0.5) * (0.03 + ef * 0.01),
    pullRadius: 7 + ef * 2,
    pullStrength: 0.04 + ef * 0.018,
    liftStrength: 0.04 + ef * 0.015,
    damage: 1 + Math.floor(ef / 2),
    woodBreakChance: 0.08 + ef * 0.12,
    blocksPerTick: Math.round(4 + ef * 2),
    restrengthenIn: randInt(100, 300),
    windOrigin: wind,
  };
}

function startTornado(preferred, cx, cz) {
  const t = makeTornado(preferred, cx, cz, cx === undefined ? S.atmosphere.windDir : (cz === undefined ? S.atmosphere.windDir : undefined));
  if (!t) return;
  S.tornadoes.push(t);
  msg("§cТорнадо коснулось земли. Класс EF" + t.ef + ".");
}

function tickTornadoes() {
  // тикаем все активные торнадо (ручные и внутри циклона)
  for (const t of S.tornadoes.slice()) {
  const dim = overworld();

  // --- направление меняется случайно, без привязки к игроку ---
  t.angle += t.meander;
  if (Math.random() < 0.12) t.angle += (Math.random() - 0.5) * 0.7;
  if (Math.random() < 0.02) t.angle += (Math.random() > 0.5 ? 1 : -1) * (0.6 + Math.random() * 0.8);
  t.angle += (Math.random() - 0.5) * 0.05;

  // --- движение: быстрое, по ветру при зарождении ---
  t.x += Math.sin(t.angle) * t.speed;
  t.z += Math.cos(t.angle) * t.speed;
  const gy = topY(dim, t.x, t.z);
  if (gy !== undefined) t.y = gy + 1;
  t.life++;

  // --- воронка меняет ширину и силу, иногда снова набирает силу ---
  t.radius = clamp(t.radius + (Math.random() - 0.5) * 0.12, 1.5, C.TORNADO_RADIUS * (1.15 + t.ef * 0.2));
  t.strength = clamp(t.strength + (Math.random() - 0.48) * 0.015, 0.5, 2.0);
  if (--t.restrengthenIn <= 0) {
    t.strength = clamp(t.strength + 0.4, 0.5, 2.0);
    t.radius = clamp(t.radius + 0.6, 1.5, C.TORNADO_RADIUS * (1.15 + t.ef * 0.2));
    t.restrengthenIn = randInt(120, 360);
  }

  // --- постепенно срывает листву, потом ветки и стволы ---
  for (let i = 0; i < t.blocksPerTick; i++) {
    const a = Math.random() * TAU;
    const r = Math.sqrt(Math.random()) * t.radius;
    const bx = Math.floor(t.x + Math.cos(a) * r);
    const bz = Math.floor(t.z + Math.sin(a) * r);
    const by = Math.floor(t.y) + randInt(0, C.TORNADO_HEIGHT);
    const b = safeBlock(dim, bx, by, bz);
    if (!b || !isTornadoBreakable(b.typeId)) continue;
    const id = b.typeId;
    // стволы и доски ломаются не сразу: сначала уходит листва
    if (isWood(id) && Math.random() > t.woodBreakChance) continue;
    try {
      b.setType("minecraft:air");
      if (Math.random() < 0.75) {
        particle(dim, "nd:dust", { x: bx + 0.5, y: by + 0.5, z: bz + 0.5 });
      }
    } catch (e) {
      // блок в незагруженном чанке — пропускаем
    }
  }
  // дополнительное снятие верхней листвы с деревьев в радиусе
  for (let i = 0; i < 3; i++) {
    const a = Math.random() * TAU;
    const r = Math.sqrt(Math.random()) * (t.radius + 2);
    const bx = Math.floor(t.x + Math.cos(a) * r);
    const bz = Math.floor(t.z + Math.sin(a) * r);
    const top = topY(dim, bx, bz);
    if (top === undefined) continue;
    for (let yy = top; yy >= top - 6; yy--) {
      const b = safeBlock(dim, bx, yy, bz);
      if (!b) break;
      if (isLeaf(b.typeId)) {
        try {
          b.setType("minecraft:air");
          particle(dim, "nd:dust", { x: bx + 0.5, y: yy + 0.5, z: bz + 0.5 });
        } catch (e) {}
        break;
      }
      if (!isPlant(b.typeId)) break;
    }
  }

  // --- засасываем, крутим и поднимаем сущностей ---
  let entities = [];
  try {
    entities = dim.getEntities({
      location: { x: t.x, y: t.y + 2, z: t.z },
      maxDistance: t.pullRadius,
    });
  } catch (e) {
    entities = [];
  }
  const hurtNow = S.tick % Math.max(1, Math.round(C.TORNADO_DAMAGE_INTERVAL_TICKS)) === 0;
  for (const e of entities) {
    if (!e.isValid()) continue;
    if (e.typeId === "minecraft:player" && !canBeHurt(e)) continue;
    const ex = e.location.x - t.x;
    const ez = e.location.z - t.z;
    const dist = Math.sqrt(ex * ex + ez * ez);
    const k = clamp(1 - dist / t.pullRadius, 0, 1);
    if (k <= 0) continue;

    let nx;
    let nz;
    if (dist > 0.01) {
      nx = -ex / dist;
      nz = -ez / dist;
    } else {
      nx = Math.random() - 0.5;
      nz = Math.random() - 0.5;
    }
    const swirlX = -nz;
    const swirlZ = nx;
    const pull = t.pullStrength * k;
    const hx = nx * pull + swirlX * pull * 0.8;
    const hz = nz * pull + swirlZ * pull * 0.8;
    const inFunnel = e.location.y < t.y + C.TORNADO_HEIGHT;
    const lift = inFunnel ? t.liftStrength * k : -0.02;
    pushEntity(e, hx, hz, lift);

    if (e.typeId === "minecraft:player" && C.TORNADO_SLOW_FALLING && k > 0.25) {
      try {
        e.addEffect("slow_falling", 60, { amplifier: 0, showParticles: false });
      } catch (err) {
        // эффект не применился — пропускаем
      }
    }
    if (hurtNow && k > 0.3) {
      try {
        e.applyDamage(t.damage);
      } catch (err) {
        // сущность защищена от урона — пропускаем
      }
    }
  }

  // --- частицы и звук ---
  if (S.tick % 1 === 0) {
    const baseAngle = (S.tick * 0.12) % TAU;
    const rings = 4;
    const perRing = 4;
    for (let ring = 0; ring < rings; ring++) {
      const heightFrac = ring / (rings - 1);
      const r = 1.2 + heightFrac * (t.radius - 1);
      const y = t.y + 0.5 + heightFrac * C.TORNADO_HEIGHT;
      for (let i = 0; i < perRing; i++) {
        const a = baseAngle + (i / perRing) * TAU + ring * 0.4;
        particle(dim, "nd:tornado_funnel", {
          x: t.x + Math.cos(a) * r,
          y: y,
          z: t.z + Math.sin(a) * r,
        });
      }
    }
    for (let i = 0; i < 4; i++) {
      const a = Math.random() * TAU;
      const r = t.radius + Math.random() * 3;
      particle(dim, "nd:dust", {
        x: t.x + Math.cos(a) * r,
        y: t.y + 0.3,
        z: t.z + Math.sin(a) * r,
      });
    }
  }
  if (S.tick % 10 === 0) {
    sound("mob.enderdragon.flap", { x: t.x, y: t.y + 4, z: t.z }, 1.4, 0.45);
  }
  } // конец цикла по всем торнадо
}

function endTornado() {
  S.tornadoes = [];
}

// ============================================================================
//  АНОМАЛЬНЫЙ ЦИКЛОН / УРАГАН
// ============================================================================

function cycloneIntensity() {
  let day = 0;
  try {
    day = Math.floor(world.getTime() / 24000);
  } catch (e) {
    day = Math.floor(S.tick / 24000);
  }
  const sessionDays = Math.floor(S.tick / 24000);
  const tod = timeOfDay();
  const night = tod >= 13000 && tod <= 23000;
  let value = 1 + day * C.CYCLONE_INTENSITY_DAY_SCALE + sessionDays * 0.05;
  if (night) value += C.CYCLONE_INTENSITY_NIGHT_BONUS;
  return clamp(value, 1, C.CYCLONE_INTENSITY_MAX);
}

function timeOfDay() {
  try {
    return world.getTimeOfDay();
  } catch (e) {
    return 0;
  }
}

function startCyclone(preferred) {
  spawnCycloneSim();
  if (S.cyclone) {
    S.cyclone.isSquall = false;
    S.cyclone.isSupercell = false;
  }
  msg("§9Циклон обрушился на мир! Вращающаяся система с дождевыми полосами.");
}

// Молния рядом со случайным игроком.
function strikeLightning(players, radiusMin, radiusMax) {
  const dim = overworld();
  const player = pick(players);
  if (!player) return;
  const a = Math.random() * TAU;
  const r = rand(radiusMin, radiusMax);
  const x = Math.floor(player.location.x + Math.cos(a) * r);
  const z = Math.floor(player.location.z + Math.sin(a) * r);
  const gy = topY(dim, x, z);
  if (gy === undefined) return;
  try {
    dim.spawnEntity("minecraft:lightning_bolt", { x: x + 0.5, y: gy + 1, z: z + 0.5 });
  } catch (e) {
    // чанк не загружен — пропускаем
  }
  for (let i = 0; i < 3; i++) {
    particle(dim, "nd:lightning", { x: x + 0.5 + rand(-0.4, 0.4), y: gy + 1 + i * 1.2, z: z + 0.5 + rand(-0.4, 0.4) });
  }
}

// Срывает один блок листвы/травы рядом с игроком.
function breakCycloneBlock(dim, player, radius) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const a = Math.random() * TAU;
    const r = Math.sqrt(Math.random()) * radius;
    const x = Math.floor(player.location.x + Math.cos(a) * r);
    const z = Math.floor(player.location.z + Math.sin(a) * r);
    const gy = topY(dim, x, z);
    if (gy === undefined) continue;
    const b = safeBlock(dim, x, gy, z);
    if (!b) continue;
    if (!isCycloneBreakable(b.typeId)) continue;
    try {
      b.setType("minecraft:air");
      if (Math.random() < 0.5) {
        particle(dim, "nd:dust", { x: x + 0.5, y: gy + 0.5, z: z + 0.5 });
      }
      return true;
    } catch (e) {
      return false;
    }
  }
  return false;
}

function maintainCycloneTornadoes() {
  const c = S.cyclone;
  if (!c) return;
  const intensity = cycloneIntensity();
  const target = clamp(Math.round(C.CYCLONE_TORNADO_COUNT_MIN + (intensity - 1)), C.CYCLONE_TORNADO_COUNT_MIN, C.CYCLONE_TORNADO_COUNT_MAX);
  c.tornadoTarget = target;
  // убираем устаревшие ссылки (торнадо живут, пока их не уберёт конец циклона)
  while (S.tornadoes.length < target) {
    const t = makeTornado(null, c.x, c.z, c.angle);
    if (!t) break;
    S.tornadoes.push(t);
  }
}

function tickCyclone() {
  const c = S.cyclone;
  if (!c) return;
  const dim = overworld();
  const players = overworldPlayers();
  if (players.length === 0) return;

  // Вращающийся ветер циклона.
  c.angle += 0.02 * c.strength;
  if (S.tick >= c.nextGustTick) {
    c.gustEndTick = S.tick + 60;
    c.nextGustTick = S.tick + Math.round(C.CYCLONE_GUST_INTERVAL_SECONDS * 20);
    for (const p of players) actionbar(p, "§bПорыв ветра!");
  }
  const gusting = S.tick < c.gustEndTick;
  const strength = (gusting ? C.CYCLONE_GUST_STRENGTH : C.CYCLONE_WIND_STRENGTH) * c.strength;

  if (S.tick % 2 === 0) {
    for (const p of players) {
      let entities = [];
      try {
        entities = dim.getEntities({ location: { x: c.x, y: p.location.y, z: c.z }, maxDistance: C.CYCLONE_WIND_RADIUS, excludeTypes: ["minecraft:item", "minecraft:xp_orb"] });
      } catch (e) {
        entities = [];
      }
      for (const e of entities) {
        if (!e.isValid()) continue;
        if (e.typeId === "minecraft:player" && !canBeHurt(e)) continue;
        const dx = e.location.x - c.x;
        const dz = e.location.z - c.z;
        const dist = Math.sqrt(dx * dx + dz * dz);
        if (dist < 0.5) continue;
        const wx = (-dz / dist) * strength;
        const wz = (dx / dist) * strength;
        pushEntity(e, wx, wz, gusting ? 0.012 : 0);
      }
    }
  }

  // Молнии и листва.
  if (S.tick >= c.nextLightningTick) {
    const minSec = Math.max(2, Math.round(C.CYCLONE_LIGHTNING_INTERVAL_MIN_SECONDS / c.strength));
    const maxSec = Math.max(minSec + 1, Math.round(C.CYCLONE_LIGHTNING_INTERVAL_MAX_SECONDS / c.strength));
    c.nextLightningTick = S.tick + randInt(minSec, maxSec) * 20;
    strikeLightning(players, C.CYCLONE_LIGHTNING_RADIUS_MIN, C.CYCLONE_LIGHTNING_RADIUS_MAX);
  }

  c.leafBudget += (C.CYCLONE_LEAVES_PER_SECOND * players.length * c.strength) / 20;
  let guard = 0;
  while (c.leafBudget >= 1 && guard < 8) {
    c.leafBudget -= 1;
    guard++;
    breakCycloneBlock(dim, pick(players), C.CYCLONE_LEAVES_RADIUS);
  }
  if (c.leafBudget > 16) c.leafBudget = 16;

  // Торнадо внутри циклона (кроме шквала).
  if (!c.isSquall) {
    maintainCycloneTornadoes();
    tickTornadoes();
  } else {
    S.tornadoes = [];
  }

  // Частицы спиральных полос циклона.
  if (S.tick % 2 === 0) {
    const baseAngle = (S.tick * 0.08 * c.strength) % TAU;
    for (let ring = 0; ring < 3; ring++) {
      const r = 4 + ring * 5;
      const y = (players[0] ? players[0].location.y : 64) + 2 + ring * 2;
      for (let i = 0; i < 4; i++) {
        const a = baseAngle + (i / 4) * TAU + ring * 0.7;
        particle(dim, "nd:cyclone_wind", {
          x: c.x + Math.cos(a) * r,
          y: y,
          z: c.z + Math.sin(a) * r,
        });
      }
    }
  }
  if (S.tick % 40 === 0) {
    for (const p of players) {
      sound("mob.enderdragon.flap", p.location, gusting ? 1.2 : 0.7, gusting ? 0.5 : 0.75);
    }
  }
}

function endCyclone() {
  // останавливаем вложенные торнадо
  S.tornadoes = [];
  S.cyclone = null;
  clearWeather();
}

function startSquall(preferred) {
  startCyclone(preferred);
  if (S.cyclone) {
    S.cyclone.isSquall = true;
    S.cyclone.tornadoTarget = 0;
  }
  S.tornadoes = [];
  if (S.cyclone) {
    msg("§bШквал: резкий ветер, возможен град.");
  }
}

function tickSquall() {
  if (S.cyclone) S.cyclone.isSquall = true;
  tickCyclone();
}

function endSquall() {
  endCyclone();
}

function startSupercell(preferred) {
  startCyclone(preferred);
  if (S.cyclone) {
    S.cyclone.isSupercell = true;
  }
  maintainCycloneTornadoes();
}

function tickSupercell() {
  if (S.cyclone) S.cyclone.isSupercell = true;
  tickCyclone();
}

function endSupercell() {
  endCyclone();
}

// ============================================================================
//  СИЛЬНЫЙ ЛИВЕНЬ С ГРОЗАМИ
// ============================================================================

function startThunderstorm() {
  clearWeather();
  S.nextLightningTick = S.tick + 20;
  S.nextWeatherTick = S.tick + 100;
}

function tickThunderstorm() {
  const players = overworldPlayers();
  if (players.length === 0) return;

  if (S.tick >= S.nextWeatherTick) {
    S.nextWeatherTick = S.tick + 100;
    clearWeather();
  }
  if (S.tick >= S.nextLightningTick) {
    S.nextLightningTick =
      S.tick +
      randInt(
        C.THUNDERSTORM_LIGHTNING_INTERVAL_MIN_SECONDS,
        C.THUNDERSTORM_LIGHTNING_INTERVAL_MAX_SECONDS
      ) *
        20;
    strikeLightning(players, C.THUNDERSTORM_LIGHTNING_RADIUS_MIN, C.THUNDERSTORM_LIGHTNING_RADIUS_MAX);
    const p = pick(players);
    sound("ambient.weather.thunder", p.location, 1.0, rand(0.8, 1.1));
  }
}

function endThunderstorm() {
  clearWeather();
}

// ============================================================================
//  МЕТЕОРИТНЫЙ ДОЖДЬ (бонус)
// ============================================================================

function startMeteorShower() {
  S.meteor = { nextSpawnTick: S.tick + 20, list: [] };
}

function tickMeteorShower() {
  const m = S.meteor;
  if (!m) return;
  const dim = overworld();
  const players = overworldPlayers();
  if (players.length === 0) return;

  // --- запускаем новый метеорит ---
  if (S.tick >= m.nextSpawnTick && m.list.length < 5) {
    const intensity = S.cyclone ? cycloneIntensity() : 1;
    const intervalTicks = Math.max(30, Math.round((C.METEOR_INTERVAL_SECONDS * 20) / intensity));
    m.nextSpawnTick = S.tick + intervalTicks;
    const p = pick(players);
    const a = Math.random() * TAU;
    const r = rand(C.METEOR_RADIUS_MIN, C.METEOR_RADIUS_MAX);
    const x = Math.floor(p.location.x + Math.cos(a) * r);
    const z = Math.floor(p.location.z + Math.sin(a) * r);
    const gy = topY(dim, x, z);
    if (gy !== undefined) {
      const total = Math.max(5, Math.round(C.METEOR_FALL_TICKS));
      m.list.push({
        x: x + 0.5,
        z: z + 0.5,
        startY: gy + 55,
        endY: gy + 1,
        t: 0,
        total: total,
      });
      sound("mob.ghast.fireball", { x: x, y: gy + 30, z: z }, 1.0, 0.7);
    }
  }

  // --- полёт и взрыв ---
  for (let i = m.list.length - 1; i >= 0; i--) {
    const f = m.list[i];
    f.t++;
    const k = f.t / f.total;
    const y = f.endY + (f.startY - f.endY) * (1 - k);
    // раскалённое ядро метеорита (тёмный камень с трещинами)
    particle(dim, "nd:meteor_core", { x: f.x, y: y, z: f.z });
    // огненный шлейф: слои частиц огня + дыма вдоль траектории падения
    // (хвост тянется вверх, так как метеорит летит вниз)
    for (let h = 0; h < 7; h++) {
      particle(dim, "nd:meteor_trail", {
        x: f.x + rand(-0.3, 0.3),
        y: y + 0.6 + h * 0.45,
        z: f.z + rand(-0.3, 0.3),
      });
    }
    for (let s = 0; s < 4; s++) {
      particle(dim, "nd:meteor_smoke", {
        x: f.x + rand(-0.5, 0.5),
        y: y + 1.0 + s * 0.6,
        z: f.z + rand(-0.5, 0.5),
      });
    }
    if (S.tick % 2 === 0) {
      sound("mob.ghast.fireball", { x: f.x, y: y, z: f.z }, 0.8, 1.4);
    }
    if (f.t >= f.total) {
      m.list.splice(i, 1);
      try {
        dim.createExplosion(
          { x: f.x, y: f.endY, z: f.z },
          C.METEOR_EXPLOSION_RADIUS,
          {
            breaksBlocks: C.METEOR_BREAK_BLOCKS,
            causesFire: C.METEOR_FIRE,
            allowUnderwater: true,
          }
        );
      } catch (e) {
        // взрыв не удался — пропускаем
      }
      particle(dim, "minecraft:huge_explosion_emitter", { x: f.x, y: f.endY + 1, z: f.z });
      sound("random.explode", { x: f.x, y: f.endY, z: f.z }, 1.5, 0.8);
    }
  }
}

function endMeteorShower() {
  S.meteor = null;
}

// ============================================================================
//  ЗЕМЛЕТРЯСЕНИЕ (бонус)
// ============================================================================

function startEarthquake() {
  S.quake = {
    budget: 0,
    nextSoundTick: S.tick,
    nextShoveTick: S.tick + 10,
  };
}

// Трещина в земле рядом с игроком: убирает верхний блок (иногда и блок под ним).
function breakQuakeBlock(dim, player, radius) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const a = Math.random() * TAU;
    const r = rand(2, radius);
    const x = Math.floor(player.location.x + Math.cos(a) * r);
    const z = Math.floor(player.location.z + Math.sin(a) * r);
    const gy = topY(dim, x, z);
    if (gy === undefined) continue;

    // сверху может лежать трава или цветок — ищем твёрдую землю под ними
    let y = gy;
    let b = safeBlock(dim, x, y, z);
    let removed = 0;
    while (b && isPlant(b.typeId) && removed < 3) {
      try {
        b.setType("minecraft:air");
      } catch (e) {
        break;
      }
      removed++;
      y--;
      b = safeBlock(dim, x, y, z);
    }
    if (!b || !isQuakeBreakable(b.typeId)) continue;

    const broken = [];
    try {
      b.setType("minecraft:air");
      broken.push({ x: x, y: y, z: z });
    } catch (e) {
      continue;
    }
    if (Math.random() < 0.5) {
      const b2 = safeBlock(dim, x, y - 1, z);
      if (b2 && isQuakeBreakable(b2.typeId)) {
        try {
          b2.setType("minecraft:air");
          broken.push({ x: x, y: y - 1, z: z });
        } catch (e) {
          // пропускаем
        }
      }
    }
    for (const c of broken) {
      particle(dim, "nd:dust", { x: c.x + 0.5, y: c.y + 0.6, z: c.z + 0.5 });
    }
    return true;
  }
  return false;
}

function tickEarthquake() {
  const q = S.quake;
  if (!q) return;
  const dim = overworld();
  const players = overworldPlayers();
  if (players.length === 0) return;

  // --- гул земли ---
  if (S.tick >= q.nextSoundTick) {
    q.nextSoundTick = S.tick + randInt(12, 24);
    for (const p of players) {
      const a = Math.random() * TAU;
      const r = rand(3, 12);
      sound(
        "random.explode",
        { x: p.location.x + Math.cos(a) * r, y: p.location.y - 2, z: p.location.z + Math.sin(a) * r },
        0.5,
        0.45
      );
    }
  }

  // --- трещины в земле ---
  q.budget += (C.EARTHQUAKE_BREAKS_PER_SECOND * players.length) / 20;
  let guard = 0;
  while (q.budget >= 1 && guard < 4) {
    q.budget -= 1;
    guard++;
    breakQuakeBlock(dim, pick(players), C.EARTHQUAKE_RADIUS);
  }
  if (q.budget > 8) q.budget = 8;

  // --- толчки существ и пыль ---
  if (S.tick >= q.nextShoveTick) {
    q.nextShoveTick = S.tick + 12;
    for (const p of players) {
      let entities = [];
      try {
        entities = dim.getEntities({
          location: p.location,
          maxDistance: 14,
          excludeTypes: ["minecraft:item", "minecraft:xp_orb"],
        });
      } catch (e) {
        entities = [];
      }
      for (const e of entities) {
        if (!e.isValid()) continue;
        if (e.typeId === "minecraft:player" && !canBeHurt(e)) continue;
        const a = Math.random() * TAU;
        pushEntity(e, Math.cos(a) * C.EARTHQUAKE_SHOVE, Math.sin(a) * C.EARTHQUAKE_SHOVE, 0.12);
      }
      for (let i = 0; i < 4; i++) {
        const a = Math.random() * TAU;
        const r = rand(2, 8);
        particle(dim, "nd:dust", {
          x: p.location.x + Math.cos(a) * r,
          y: p.location.y + 0.2,
          z: p.location.z + Math.sin(a) * r,
        });
      }
    }
  }
}

function endEarthquake() {
  S.quake = null;
}

// ============================================================================
//  Описание бедствий
// ============================================================================

const DISASTERS = {
  tornado: {
    label: "Торнадо",
    name: "§cТОРНАДО",
    warn: "§cВнимание! К вам приближается ТОРНАДО! Спрячьтесь под землёй или бегите в сторону.",
    start: "§cТорнадо коснулось земли! Оно ломает деревья и засасывает всё вокруг.",
    end: "§aТорнадо утихло. Можно выдохнуть.",
    enabled: () => isEnabled("tornado"),
    weight: () => C.TORNADO_WEIGHT,
    duration: () => C.TORNADO_DURATION_SECONDS,
    startFn: startTornado,
    tickFn: tickTornadoes,
    endFn: endTornado,
  },
  cyclone: {
    label: "Циклон",
    name: "§9ЦИКЛОН",
    warn: "§9Внимание! Приближается аномальный ЦИКЛОН! Будет сильный ветер, ливень и молнии.",
    start: "§9Циклон обрушился на мир! Ветер срывает листву, небо потемнело.",
    end: "§aЦиклон ушёл. Погода проясняется.",
    enabled: () => isEnabled("cyclone"),
    weight: () => C.CYCLONE_WEIGHT,
    duration: () => C.CYCLONE_DURATION_SECONDS,
    startFn: startCyclone,
    tickFn: tickCyclone,
    endFn: endCyclone,
  },
  thunderstorm: {
    label: "Гроза",
    name: "§eСИЛЬНАЯ ГРОЗА",
    warn: "§eВнимание! Приближается сильная гроза с частыми молниями! Не стойте на открытом месте.",
    start: "§eГроза началась! Молнии бьют рядом, ливень стеной.",
    end: "§aГроза прошла. Погода проясняется.",
    enabled: () => isEnabled("thunderstorm"),
    weight: () => C.THUNDERSTORM_WEIGHT,
    duration: () => C.THUNDERSTORM_DURATION_SECONDS,
    startFn: startThunderstorm,
    tickFn: tickThunderstorm,
    endFn: endThunderstorm,
  },
  squall: {
    label: "Шквал",
    name: "§bШКВАЛ",
    warn: "§bПриближается шквал: резкий ветер и дождь.",
    start: "§bШквал обрушился на мир! Ветер резко усилился.",
    end: "§aШквал прошёл.",
    enabled: () => isEnabled("squall"),
    weight: () => C.SQUALL_WEIGHT,
    duration: () => C.SQUALL_DURATION_SECONDS,
    startFn: startSquall,
    tickFn: tickSquall,
    endFn: endSquall,
  },
  supercell: {
    label: "Суперячейка",
    name: "§5СУПЕРЯЧЕЙКА",
    warn: "§5Формируется суперячейка: возможны торнадо и град.",
    start: "§5Суперячейка активна! Внутри могут родиться торнадо.",
    end: "§aСуперячейка распалась.",
    enabled: () => isEnabled("supercell"),
    weight: () => C.SUPERCELL_WEIGHT,
    duration: () => C.SUPERCELL_DURATION_SECONDS,
    startFn: startSupercell,
    tickFn: tickSupercell,
    endFn: endSupercell,
  },
};

const DISASTER_IDS = Object.keys(DISASTERS);

// ============================================================================
//  Планировщик и управление текущим бедствием
// ============================================================================

function chooseDisaster() {
  const ids = DISASTER_IDS.filter((id) => DISASTERS[id].enabled() && DISASTERS[id].weight() > 0);
  if (ids.length === 0) return null;
  let total = 0;
  for (const id of ids) total += DISASTERS[id].weight();
  let r = Math.random() * total;
  for (const id of ids) {
    r -= DISASTERS[id].weight();
    if (r <= 0) return id;
  }
  return ids[ids.length - 1];
}

function scheduleNext() {
  if (!modEnabled()) {
    S.nextTick = null;
    return;
  }
  // Следующий шторм не по расписанию: случайная пауза.
  S.nextTick = S.tick + randInt(60, 240) * 20;
}

function startWarning(id) {
  S.state = "warning";
  S.current = id;
  S.timer = clamp(Math.round(C.WARNING_SECONDS), 3, 60) * 20;
  const d = DISASTERS[id];
  msg(d.warn);
  for (const p of overworldPlayers()) {
    try {
      p.playSound("note.pling", { volume: 1.0, pitch: 0.7 });
    } catch (e) {
      // пропускаем
    }
  }
}

function beginDisaster() {
  const d = DISASTERS[S.current];
  S.state = "active";
  S.timer = Math.max(5, Math.round(d.duration())) * 20;
  msg(d.start);
  try {
    d.startFn();
  } catch (e) {
    console.warn("[NaturalDisasters] start " + S.current + ": " + e);
  }
  for (const p of overworldPlayers()) {
    actionbar(p, d.name + " §7началось");
  }
}

function endDisaster() {
  const id = S.current;
  const d = DISASTERS[id];
  try {
    d.endFn();
  } catch (e) {
    console.warn("[NaturalDisasters] end " + id + ": " + e);
  }
  msg(d.end);
  S.state = "idle";
  S.current = null;
  S.timer = 0;
  S.tornadoes = [];
  S.cyclone = null;
  S.meteor = null;
  S.quake = null;
  scheduleNext();
}

// Мгновенно останавливает предупреждение или активное бедствие.
function stopCurrent(announce) {
  const wasActive = S.state === "active";
  if (S.state !== "idle" && S.current && DISASTERS[S.current]) {
    try {
      DISASTERS[S.current].endFn();
    } catch (e) {
      console.warn("[NaturalDisasters] stop " + S.current + ": " + e);
    }
  }
  S.state = "idle";
  S.current = null;
  S.timer = 0;
  S.tornadoes = [];
  S.cyclone = null;
  S.meteor = null;
  S.quake = null;
  if (announce && wasActive) msg("§eТекущее бедствие остановлено.");
  scheduleNext();
}

// Ручной запуск бедствия прямо сейчас (из меню или команды): без предупреждения.
function launchNow(id, preferred) {
  const d = DISASTERS[id];
  if (!d) return;
  if (!modEnabled()) {
    reply(preferred, "§cАддон сейчас выключен. Включи его в меню или командой §e/scriptevent nd on§c.");
    return;
  }
  if (S.state !== "idle") stopCurrent(false);
  S.state = "active";
  S.current = id;
  S.timer = Math.max(5, Math.round(d.duration())) * 20;
  msg(d.start);
  try {
    d.startFn(preferred);
  } catch (e) {
    console.warn("[NaturalDisasters] launch " + id + ": " + e);
  }
  for (const p of overworldPlayers()) {
    actionbar(p, d.name + " §eзапущено вручную");
    try {
      p.playSound("ambient.weather.thunder", { volume: 1.0, pitch: 1.0 });
    } catch (e) {
      // пропускаем
    }
    try {
      p.playSound("note.pling", { volume: 1.0, pitch: 1.3 });
    } catch (e) {
      // пропускаем
    }
  }
}

// Реакция на смену настроек: сразу применяем к планировщику.
function applySettingChange() {
  if (!modEnabled()) {
    if (S.state !== "idle") stopCurrent(false);
    S.nextTick = null;
    return;
  }
  if (S.state === "idle" && S.nextTick === null) {
    S.nextTick = S.tick + firstDelayTicks();
  }
}

function updateAtmosphere() {
  const a = S.atmosphere;
  const tod = timeOfDay();
  const baseTemp = 18 + 8 * Math.sin((tod / 24000) * TAU - Math.PI / 2);
  a.temperature += (baseTemp - a.temperature) * 0.02 + (Math.random() - 0.5) * 0.3;
  a.humidity += (0.55 - a.humidity) * 0.01 + (Math.random() - 0.5) * 0.02;
  a.humidity = clamp(a.humidity, 0.1, 0.95);
  a.pressure += (Math.random() - 0.5) * 0.5;
  a.pressure = clamp(a.pressure, 980, 1035);
  a.pressureHistory.push(a.pressure);
  if (a.pressureHistory.length > 60) a.pressureHistory.shift();
  a.instability = clamp(a.humidity * (a.temperature / 20) - (a.pressure - 1000) / 30, 0, 1);
  a.windDir += (Math.random() - 0.5) * 0.05;
  a.windSpeed = 0.05 + a.instability * 0.25 + Math.random() * 0.03;

  // Автоматическое рождение воздушных масс и штормов из поля.
  if (S.nextStormTick === null) S.nextStormTick = S.tick + randInt(20, 60) * 20;
  if (S.tick >= S.nextStormTick) {
    S.nextStormTick = S.tick + randInt(30, 90) * 20;
    spawnStormCell();
  }
  if (S.fronts.length < 2 && Math.random() < 0.03) spawnFront();
  if (!S.cyclone && Math.random() < 0.006 * (a.instability + 0.25) && isEnabled("cyclone")) spawnCycloneSim();
  S.storms = S.storms.filter((s) => s.age < s.duration);
  S.fronts = S.fronts.filter((f) => f.age < 20 * 600);
}


function windAt(x, z) {
  const t = S.tick / 100;
  let wx = Math.sin((z + x) / 47 + t * 0.07) * 0.12 + Math.cos((x - z) / 31 + t * 0.05) * 0.08;
  let wz = Math.cos((x - z) / 43 + t * 0.06) * 0.12 + Math.sin((z + x) / 29 + t * 0.04) * 0.08;
  if (S.cyclone) {
    const dx = x - S.cyclone.x;
    const dz = z - S.cyclone.z;
    const dist = Math.sqrt(dx * dx + dz * dz);
    if (dist > 0.1 && dist < 48) {
      const swirl = 0.18 / (1 + dist / 12);
      wx += (-dz / dist) * swirl;
      wz += (dx / dist) * swirl;
      // притяжение к центру циклона
      wx -= (dx / dist) * 0.04;
      wz -= (dz / dist) * 0.04;
    }
  }
  for (const st of S.storms) {
    const dx = x - st.x;
    const dz = z - st.z;
    const dist = Math.sqrt(dx * dx + dz * dz);
    if (dist < 35) {
      const gust = st.strength * 0.08 * (1 - dist / 35);
      wx += (Math.random() - 0.5) * gust;
      wz += (Math.random() - 0.5) * gust;
    }
  }
  return { x: wx, z: wz };
}

function sampleField(x, z) {
  const a = S.atmosphere;
  const t = S.tick / 100;
  let temperature = a.temperature + 4 * Math.sin(x / 60 + t * 0.03) + 3 * Math.cos(z / 50 - t * 0.02);
  let humidity = clamp(a.humidity + 0.18 * Math.sin((x + z) / 40 + t * 0.04), 0.1, 0.95);
  let pressure = a.pressure + 6 * Math.sin(x / 70 + t * 0.02) - 4 * Math.cos(z / 55 + t * 0.03);
  let instability = a.instability;
  if (S.cyclone) {
    const dx = x - S.cyclone.x;
    const dz = z - S.cyclone.z;
    const dist = Math.sqrt(dx * dx + dz * dz);
    if (dist < S.cyclone.bandRadius + 10) {
      pressure -= 18 * (1 - dist / (S.cyclone.bandRadius + 10));
      humidity = clamp(humidity + 0.25 * (1 - dist / (S.cyclone.bandRadius + 10)), 0.1, 0.95);
      instability = clamp(instability + 0.35 * (1 - dist / (S.cyclone.bandRadius + 10)), 0, 1);
    }
  }
  for (const f of S.fronts) {
    // расстояние до линии фронта
    const nx = Math.cos(f.angle);
    const nz = Math.sin(f.angle);
    const dist = Math.abs((x - f.x) * nx + (z - f.z) * nz);
    if (dist < 6) {
      instability = clamp(instability + 0.4 * (1 - dist / 6), 0, 1);
      humidity = clamp(humidity + 0.2 * (1 - dist / 6), 0.1, 0.95);
    }
  }
  for (const st of S.storms) {
    const dx = x - st.x;
    const dz = z - st.z;
    const dist = Math.sqrt(dx * dx + dz * dz);
    if (dist < 30) {
      instability = clamp(instability + st.strength * 0.35 * (1 - dist / 30), 0, 1);
      humidity = clamp(humidity + 0.2 * (1 - dist / 30), 0.1, 0.95);
    }
  }
  const w = windAt(x, z);
  const speed = Math.hypot(w.x, w.z);
  return {
    temperature: temperature,
    humidity: humidity,
    pressure: pressure,
    instability: instability,
    windX: w.x,
    windZ: w.z,
    windSpeed: speed,
    windDir: Math.atan2(w.x, w.z),
  };
}

function spawnStormCell() {
  if (!modEnabled()) return;
  const players = overworldPlayers();
  if (players.length === 0) return;
  const p = pick(players);
  const f = sampleField(p.location.x, p.location.z);
  if (f.instability < 0.15 && Math.random() > 0.35) return;
  const types = [];
  if (isEnabled("thunderstorm")) types.push("thunderstorm");
  if (isEnabled("squall")) types.push("squall");
  if (f.instability > 0.55 && isEnabled("supercell")) types.push("supercell");
  if (types.length === 0) return;
  const type = pick(types);
  const angle = Math.random() * TAU;
  const r = rand(24, 52);
  const x = p.location.x + Math.cos(angle) * r;
  const z = p.location.z + Math.sin(angle) * r;
  const duration = (type === "supercell" ? C.SUPERCELL_DURATION_SECONDS : type === "squall" ? C.SQUALL_DURATION_SECONDS : C.THUNDERSTORM_DURATION_SECONDS) * 20;
  S.storms.push({
    type: type,
    x: x,
    z: z,
    strength: 0.45 + Math.random() * 0.5,
    age: 0,
    duration: duration,
    lightningTimer: randInt(20, 60),
    tornadoTimer: type === "supercell" ? randInt(100, 220) : 999999,
  });
}

function spawnFront() {
  const players = overworldPlayers();
  if (players.length === 0) return;
  const p = pick(players);
  const angle = Math.random() * TAU;
  const r = rand(30, 60);
  S.fronts.push({
    type: Math.random() < 0.5 ? "cold" : "warm",
    x: p.location.x + Math.cos(angle) * r,
    z: p.location.z + Math.sin(angle) * r,
    angle: angle + Math.PI / 2,
    speed: 0.015 + Math.random() * 0.025,
    age: 0,
  });
}

function spawnCycloneSim() {
  const players = overworldPlayers();
  if (players.length === 0) return;
  const p = pick(players);
  const angle = Math.random() * TAU;
  const r = rand(45, 75);
  S.cyclone = {
    x: p.location.x + Math.cos(angle) * r,
    z: p.location.z + Math.sin(angle) * r,
    angle: angle,
    strength: 0.8 + Math.random() * 0.4,
    age: 0,
    duration: C.CYCLONE_DURATION_SECONDS * 20,
    eye: 7,
    bandRadius: 26,
    isSquall: false,
    isSupercell: false,
    tornadoTarget: 0,
    gustEndTick: 0,
    nextGustTick: S.tick + randInt(5, 10) * 20,
    nextLightningTick: S.tick + 40,
    leafBudget: 0,
  };
  msg("§9Циклон формируется: вращающаяся система с дождевыми полосами.");
  maintainCycloneTornadoes();
}

function moveStorms() {
  for (const st of S.storms) {
    st.age += 20;
    const w = windAt(st.x, st.z);
    st.x += w.x * 0.35 * 20;
    st.z += w.z * 0.35 * 20;
    st.strength = clamp(st.strength + (Math.random() - 0.5) * 0.02, 0.3, 1.2);
    if (st.type === "supercell" && --st.tornadoTimer <= 0) {
      st.tornadoTimer = randInt(120, 260);
      if (isEnabled("tornado")) {
        const t = makeTornado(null, st.x, st.z, windAt(st.x, st.z).x > 0 ? Math.atan2(windAt(st.x, st.z).x, windAt(st.x, st.z).z) : S.atmosphere.windDir);
        if (t) S.tornadoes.push(t);
      }
    }
    if (--st.lightningTimer <= 0) {
      st.lightningTimer = Math.max(20, Math.round((6 - st.strength * 4) * 20));
      strikeLightningFrom(st.x, st.z, st.strength);
    }
  }
  for (const f of S.fronts) {
    f.age += 20;
    const nx = Math.cos(f.angle);
    const nz = Math.sin(f.angle);
    f.x += nx * f.speed * 20;
    f.z += nz * f.speed * 20;
  }
  if (S.cyclone) {
    const c = S.cyclone;
    c.age += 20;
    const w = windAt(c.x, c.z);
    c.x += w.x * 0.25 * 20;
    c.z += w.z * 0.25 * 20;
    c.angle += 0.02 * c.strength;
    if (c.age >= c.duration) {
      endCyclone();
    } else {
      maintainCycloneTornadoes();
    }
  }
}

function strikeLightningFrom(x, z, strength) {
  const dim = overworld();
  const players = overworldPlayers();
  if (players.length === 0) return;
  const a = rand(0, TAU);
  const r = rand(2, 18);
  const lx = Math.floor(x + Math.cos(a) * r);
  const lz = Math.floor(z + Math.sin(a) * r);
  const gy = topY(dim, lx, lz);
  if (gy === undefined) return;
  try {
    dim.spawnEntity("minecraft:lightning_bolt", { x: lx + 0.5, y: gy + 1, z: lz + 0.5 });
  } catch (e) {}
  for (let i = 0; i < 3; i++) {
    particle(dim, "nd:lightning", { x: lx + 0.5, y: gy + 1 + i * 1.2, z: lz + 0.5 });
  }
  sound("ambient.weather.thunder", { x: lx + 0.5, y: gy + 1, z: lz + 0.5 }, 0.9 + strength * 0.4, rand(0.8, 1.1));
}

let cloudGeometryFailed = false;
let cloudEntities = [];

function cleanupCloudEntities() {
  try {
    const dim = overworld();
    const all = dim.getEntities();
    for (const e of all) {
      if (e.typeId === "nd:cloud_plane") {
        try { e.remove(); } catch (err) {}
      }
    }
  } catch (e) {
    ndError("cleanup clouds", e);
  }
}

function spawnCloudEntity(player) {
  try {
    const dim = overworld();
    const a = Math.random() * TAU;
    const r = Math.sqrt(Math.random()) * 35;
    const wind = windAt(player.location.x, player.location.z);
    const x = player.location.x + Math.cos(a) * r + wind.x * 18;
    const z = player.location.z + Math.sin(a) * r + wind.z * 18;
    const y = 96 + Math.random() * 22;
    const yaw = Math.random() * 360;
    const e = dim.spawnEntity("nd:cloud_plane", { x: x, y: y, z: z });
    try { e.addTag("nd:cloud_plane"); } catch (err) {}
    try { e.teleport({ x: x, y: y, z: z }, { rotation: { x: 0, y: yaw } }); } catch (err) {}
    return e;
  } catch (e) {
    ndError("spawn cloud", e);
    cloudGeometryFailed = true;
    return null;
  }
}

function tickCloudLayer() {
  if (cloudGeometryFailed) return;
  const players = overworldPlayers();
  if (players.length === 0) return;

  // Убираем мёртвые ссылки.
  cloudEntities = cloudEntities.filter((e) => {
    try { return e.isValid(); } catch (err) { return false; }
  });

  const target = Math.min(18, 6 + players.length * 6);

  // Обновляем существующие облака.
  const toRemove = [];
  for (const e of cloudEntities) {
    let nearest = null;
    let best = Infinity;
    for (const p of players) {
      const dx = p.location.x - e.location.x;
      const dz = p.location.z - e.location.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < best) { best = d2; nearest = p; }
    }
    if (!nearest || best > 80 * 80) {
      try { e.remove(); } catch (err) {}
      toRemove.push(e);
      continue;
    }
    const wind = windAt(e.location.x, e.location.z);
    const yaw = (function () {
      try { return e.getRotation().y; } catch (err) { return Math.random() * 360; }
    })();
    try {
      e.teleport(
        {
          x: e.location.x + wind.x * 1.4 + (Math.random() - 0.5) * 0.3,
          y: e.location.y,
          z: e.location.z + wind.z * 1.4 + (Math.random() - 0.5) * 0.3,
        },
        { rotation: { x: 0, y: yaw } }
      );
    } catch (err) {
      ndError("cloud teleport", err);
      cloudGeometryFailed = true;
      return;
    }
  }

  cloudEntities = cloudEntities.filter((e) => toRemove.indexOf(e) === -1 && e.isValid());
  // Убираем лишние/удалённые и добираем до target.
  cloudEntities = cloudEntities.filter((e) => {
    try { return e.isValid(); } catch (err) { return false; }
  });
  while (cloudEntities.length < target && !cloudGeometryFailed) {
    const ne = spawnCloudEntity(pick(players));
    if (!ne) break;
    cloudEntities.push(ne);
  }
}

function tickWeatherSimulation() {
  const players = overworldPlayers();
  if (players.length === 0) return;

  // Погода всегда clear: ванильные облака и дождь не используем.
  if (S.tick % 100 === 0) clearWeather();

  // Перемещение воздушных масс.
  if (S.tick % 20 === 0) moveStorms();

  // Облака: геометрия-плоскости (сущности), движутся по ветру.
  if (S.tick % 2 === 0) {
    tickCloudLayer();
  }

  // Осадки: свои частицы в зонах дождя/снега/града.
  if (S.tick % 1 === 0) {
    for (const p of players) {
      const f = sampleField(p.location.x, p.location.z);
      const precip = f.humidity > 0.62 && (f.instability > 0.25 || S.storms.length > 0);
      if (!precip) continue;
      const dim = overworld();
      const wind = windAt(p.location.x, p.location.z);
      const rainType = f.temperature < 2 ? "snow" : (f.instability > 0.75 ? "hail" : "rain");
      const density = clamp((f.humidity - 0.55) * 2 + f.instability * 0.8, 0.2, 1.2);
      const count = Math.round(12 + density * 28);
      for (let i = 0; i < count; i++) {
        const x = p.location.x + (Math.random() - 0.5) * 24;
        const z = p.location.z + (Math.random() - 0.5) * 24;
        const y = p.location.y + 8 + Math.random() * 12;
        const id = rainType === "snow" ? "nd:snow" : rainType === "hail" ? "nd:hail" : "nd:rain";
        particle(dim, id, { x: x, y: y, z: z });
        // снос осадков ветром
        if (Math.random() < 0.3) particle(dim, id, { x: x + wind.x * 8, y: y - 2, z: z + wind.z * 8 });
      }
      // брызги на земле
      if (S.tick % 4 === 0) {
        for (let i = 0; i < 6; i++) {
          const x = p.location.x + (Math.random() - 0.5) * 16;
          const z = p.location.z + (Math.random() - 0.5) * 16;
          const gy = topY(dim, x, z);
          if (gy !== undefined) particle(dim, "nd:dust", { x: x, y: gy + 0.2, z: z });
        }
      }
    }
  }

  // Ветер влияет на мир: качает и срывает листву, толкает сущностей.
  if (S.tick % 2 === 0) {
    for (const p of players) {
      const f = sampleField(p.location.x, p.location.z);
      const w = windAt(p.location.x, p.location.z);
      const strength = f.windSpeed;
      if (strength < 0.08) continue;
      // толчок сущностей
      let entities = [];
      try {
        entities = overworld().getEntities({ location: p.location, maxDistance: 24, excludeTypes: ["minecraft:item", "minecraft:xp_orb"] });
      } catch (e) {
        entities = [];
      }
      for (const e of entities) {
        if (!e.isValid()) continue;
        if (e.typeId === "minecraft:player" && !canBeHurt(e)) continue;
        pushEntity(e, w.x * strength * 0.6, w.z * strength * 0.6, strength > 0.2 ? 0.01 : 0);
      }
      // срыв листвы/травы
      let guard = 0;
      while (guard < 3) {
        guard++;
        const a2 = Math.random() * TAU;
        const r = Math.sqrt(Math.random()) * 14;
        const x = Math.floor(p.location.x + Math.cos(a2) * r);
        const z = Math.floor(p.location.z + Math.sin(a2) * r);
        const gy = topY(overworld(), x, z);
        if (gy === undefined) continue;
        const b = safeBlock(overworld(), x, gy, z);
        if (!b) continue;
        if (isCycloneBreakable(b.typeId) && Math.random() < 0.35 + strength * 0.5) {
          try {
            b.setType("minecraft:air");
            particle(overworld(), "nd:dust", { x: x + 0.5, y: gy + 0.5, z: z + 0.5 });
          } catch (e) {}
        }
        if (isWood(b.typeId) && strength > 0.22 && Math.random() < 0.08) {
          try {
            b.setType("minecraft:air");
            particle(overworld(), "nd:dust", { x: x + 0.5, y: gy + 0.5, z: z + 0.5 });
          } catch (e) {}
        }
      }
    }
  }

  // Лужи/снег по погоде (редко, простыми блоками).
  if (S.tick % 60 === 0) {
    for (const p of players) {
      const f = sampleField(p.location.x, p.location.z);
      if (f.temperature < 1 && f.humidity > 0.7) {
        const x = Math.floor(p.location.x + (Math.random() - 0.5) * 10);
        const z = Math.floor(p.location.z + (Math.random() - 0.5) * 10);
        const gy = topY(overworld(), x, z);
        if (gy === undefined) continue;
        const b = safeBlock(overworld(), x, gy, z);
        const above = safeBlock(overworld(), x, gy + 1, z);
        if (b && above && above.typeId === "minecraft:air" && (b.typeId === "minecraft:grass_block" || b.typeId === "minecraft:dirt")) {
          try {
            above.setType("minecraft:snow_layer");
          } catch (e) {}
        }
      }
    }
  }
}
function chooseStorm() {
  const a = S.atmosphere;
  if (a.instability > 0.7 && isEnabled("supercell")) return "supercell";
  if (a.windSpeed > 0.22 && isEnabled("squall")) return "squall";
  if (a.instability > 0.45 && isEnabled("cyclone")) return "cyclone";
  if (a.instability > 0.3 && isEnabled("thunderstorm")) return "thunderstorm";
  return isEnabled("tornado") ? "tornado" : chooseDisaster();
}

function schedulerTick() {
  if (S.tick % 20 !== 0) return; // проверяем раз в секунду
  const players = overworldPlayers();
  if (players.length === 0) return;
  if (S.nextTick === null) S.nextTick = S.tick + firstDelayTicks();
  if (S.tick < S.nextTick) return;
  // Шторм зарождается из состояния атмосферы, а не по расписанию.
  updateAtmosphere();
  const chance = 0.03 + S.atmosphere.instability * 0.12;
  if (Math.random() > chance) {
    S.nextTick = S.tick + randInt(1, 4) * 20;
    return;
  }
  let id = chooseStorm();
  if (!id) return;
  startWarning(id);
}

function warningTick() {
  S.timer--;
  if (S.timer % 20 === 0) {
    const sec = Math.ceil(S.timer / 20);
    if (sec > 0) {
      const d = DISASTERS[S.current];
      for (const p of overworldPlayers()) {
        actionbar(p, d.name + " §7приближается");
        if (sec <= 5) {
          try {
            p.playSound("note.pling", { volume: 1.0, pitch: 1.4 });
          } catch (e) {
            // пропускаем
          }
        }
      }
    }
  }
  if (S.timer <= 0) beginDisaster();
}

function activeTick() {
  const d = DISASTERS[S.current];
  S.timer--;
  try {
    d.tickFn();
  } catch (e) {
    console.warn("[NaturalDisasters] tick " + S.current + ": " + e);
  }
  if (S.timer <= 0) endDisaster();
}

// Строки статуса для чата и меню.
function statusLines() {
  const on = modEnabled();
  const lines = [];
  lines.push("§7Аддон: " + (on ? "§aвключён" : "§cвыключен"));
  lines.push(
    "§7Бедствия: " +
      DISASTER_IDS.map((id) => DISASTERS[id].label + (isEnabled(id) ? " §aвкл" : " §cвыкл")).join("§7, ")
  );
  if (S.state === "active" && S.current) {
    lines.push(
      "§7Сейчас идёт: " + DISASTERS[S.current].name + " §7(осталось " + Math.ceil(S.timer / 20) + " сек.)"
    );
  } else if (S.state === "warning" && S.current) {
    lines.push("§7Предупреждение: " + DISASTERS[S.current].name + " §7(скоро)");
  } else if (!on) {
    lines.push("§7Следующее бедствие: не запланировано");
  } else {
    lines.push("§7Следующее бедствие: §7скоро, по состоянию атмосферы");
  }
  return lines;
}

// ============================================================================
//  Предмет «Пульт бедствий»
// ============================================================================

const ITEM_ID = "nd:disaster_remote";
const FALLBACK_ITEM_ID = "minecraft:clock";
const ITEM_MARK = "nd:remote";
const FALLBACK_NAME = "§cПульт бедствий";
const ITEM_LORE = ["§7Нажми, чтобы открыть меню бедствий"];

// Создаёт пульт. Если кастомный предмет не загрузился (например, ресурспак
// не включён и игра не знает nd:disaster_remote), берём ванильные часы
// с тем же названием и меткой — они работают так же.
function makeRemoteItem() {
  try {
    const stack = new ItemStack(ITEM_ID, 1);
    stack.setLore(ITEM_LORE);
    stack.setDynamicProperty(ITEM_MARK, true);
    return stack;
  } catch (e) {
    // кастомный предмет недоступен — пробуем ванильные часы
  }
  try {
    const stack = new ItemStack(FALLBACK_ITEM_ID, 1);
    stack.nameTag = FALLBACK_NAME;
    stack.setLore(ITEM_LORE);
    stack.setDynamicProperty(ITEM_MARK, true);
    return stack;
  } catch (e) {
    return undefined;
  }
}

function isRemoteItem(stack) {
  if (!stack) return false;
  try {
    if (stack.typeId === ITEM_ID) return true;
    if (stack.typeId !== FALLBACK_ITEM_ID) return false;
    if (stack.getDynamicProperty(ITEM_MARK) === true) return true;
    return stack.nameTag === FALLBACK_NAME;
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

const greeted = new Set();

function greetPlayer(player) {
  if (!isValidPlayer(player)) return;
  const pid = player.id;
  if (greeted.has(pid)) return;
  greeted.add(pid);

  if (modEnabled() && S.nextTick === null) S.nextTick = S.tick + firstDelayTicks();

  const result = giveRemote(player);
  const lines = [];
  lines.push("§aАддон «Природные бедствия» загружен и работает.");
  lines.push("§aNaturalDisasters 2.6 loaded");
  for (const l of statusLines()) lines.push(l);
  if (result === "given") {
    lines.push(
      "§eПульт «Пульт бедствий» выдан в инвентарь. Нажми на него (ПКМ на ПК или нажатие на телефоне), чтобы открыть меню."
    );
  } else if (result === "already") {
    lines.push("§eПульт «Пульт бедствий» уже у тебя в инвентаре. Нажми на него, чтобы открыть меню.");
  } else if (result === "full") {
    lines.push("§cВ инвентаре нет свободного места для пульта. Освободи слот и введи в чате: §e/scriptevent nd give");
  }
  lines.push("§7Если меню не открылось, введи в чате: §e/scriptevent nd help");
  for (const l of lines) {
    try {
      player.sendMessage(C.CHAT_PREFIX + l);
    } catch (e) {
      // игрок уже вышел
    }
  }
  actionbar(player, result === "full" ? "§cОсвободи слот под пульт" : "§eПульт бедствий у тебя в инвентаре");
  try {
    player.playSound("note.pling", { volume: 1.0, pitch: 0.8 });
  } catch (e) {
    // пропускаем
  }
}

// ============================================================================
//  Меню (формы @minecraft/server-ui)
// ============================================================================

// Показывает форму. Возвращает ответ, undefined (игрок закрыл) или null (ошибка).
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
      console.warn("[NaturalDisasters] form error: " + e);
      return null;
    }
  }
  return undefined;
}

async function showMainMenu(player) {
  if (!isValidPlayer(player)) return;
  const actions = [];
  const resp = await askForm(player, () => {
    actions.length = 0;
    const form = new ActionFormData();
    form.title("§cПульт бедствий");
    form.body(statusLines().join("\n"));
    for (const id of DISASTER_IDS) {
      const d = DISASTERS[id];
      form.button((isEnabled(id) ? "§e" : "§8") + "Запустить: " + d.name);
      actions.push({ type: "launch", id: id });
    }
    if (S.state !== "idle") {
      form.button("§cОстановить текущее бедствие");
      actions.push({ type: "stop" });
    }
    form.button("§bНастройки: включить / выключить");
    actions.push({ type: "settings" });
    form.button("§7Сбросить настройки");
    actions.push({ type: "reset" });
    form.button("§7Помощь и команды");
    actions.push({ type: "help" });
    return form;
  });

  if (resp === null) {
    reply(player, "§cМеню не открылось. Используй команды в чате: §e/scriptevent nd help");
    return;
  }
  if (!resp || resp.selection === undefined) return;
  const action = actions[resp.selection];
  if (!action) return;

  if (action.type === "launch") {
    launchNow(action.id, player);
  } else if (action.type === "stop") {
    if (S.state === "idle") reply(player, "§7Сейчас нет активного бедствия.");
    else stopCurrent(true);
  } else if (action.type === "settings") {
    await showSettingsMenu(player);
  } else if (action.type === "reset") {
    clearSettings();
    applySettingChange();
    reply(player, "§aНастройки сброшены к стандартным (как в config.js).");
  } else if (action.type === "help") {
    sendHelp(player);
  }
}

async function showSettingsMenu(player) {
  const resp = await askForm(player, () => {
    const form = new ModalFormData();
    form.title("§bНастройки бедствий");
    form.toggle("Аддон включён (главный выключатель)", modEnabled());
    form.toggle("Торнадо", isEnabled("tornado"));
    form.toggle("Циклон / ураган", isEnabled("cyclone"));
    form.toggle("Сильная гроза", isEnabled("thunderstorm"));
    form.toggle("Шквал", isEnabled("squall"));
    form.toggle("Суперячейка", isEnabled("supercell"));
    form.submitButton("Сохранить");
    return form;
  });

  if (resp === null) {
    reply(player, "§cМеню не открылось. Используй команды в чате: §e/scriptevent nd help");
    return;
  }
  if (!resp) return;
  const values = resp.formValues;
  if (!values || values.length < 6) {
    reply(player, "§cНе удалось прочитать настройки. Попробуй ещё раз или используй команды: §e/scriptevent nd help");
    return;
  }

  writeSetting("enabled", !!values[0]);
  for (let i = 0; i < DISASTER_IDS.length; i++) {
    writeSetting(DISASTER_IDS[i], !!values[i + 1]);
  }
  applySettingChange();

  reply(player, "§aНастройки сохранены и уже действуют.");
  for (const l of statusLines()) reply(player, l);
  if (modEnabled() && DISASTER_IDS.every((id) => !isEnabled(id))) {
    reply(player, "§eВсе бедствия выключены: автоматически они запускаться не будут. Можно запускать вручную из меню.");
  }
}

function sendHelp(player) {
  const lines = [
    "§eПульт бедствий — как пользоваться:",
    "§7Пульт лежит в инвентаре. Нажми на него (ПКМ на ПК или нажатие на телефоне) — откроется меню: запуск любого бедствия, настройки, статус, сброс.",
    "§7Если меню не открывается, вводи в чат команды:",
    "§e/scriptevent nd help §7— эта справка",
    "§e/scriptevent nd status §7— статус и время до следующего бедствия",
    "§e/scriptevent nd menu §7— открыть меню ещё раз",
    "§e/scriptevent nd give §7— выдать пульт",
    "§e/scriptevent nd tornado §7— запустить торнадо прямо сейчас (cyclone, thunderstorm, squall, supercell)",
    "§e/scriptevent nd stop §7— остановить текущее бедствие",
    "§e/scriptevent nd on §7/ §e/scriptevent nd off §7— включить / выключить аддон",
    "§e/scriptevent nd toggle tornado §7— включить / выключить одно бедствие (или enable / disable; вместо названия можно all)",
    "§e/scriptevent nd reset §7— вернуть стандартные настройки",
  ];
  for (const l of lines) reply(player, l);
}

// ============================================================================
//  Команды /scriptevent nd ...
// ============================================================================

const CMD_ALIASES = {
  help: "help",
  "?": "help",
  помощь: "help",
  menu: "menu",
  меню: "menu",
  пульт: "menu",
  give: "give",
  выдать: "give",
  status: "status",
  статус: "status",
  stop: "stop",
  стоп: "stop",
  остановить: "stop",
  on: "on",
  вкл: "on",
  включить: "on",
  off: "off",
  выкл: "off",
  выключить: "off",
  reset: "reset",
  сброс: "reset",
  enable: "enable",
  disable: "disable",
  toggle: "toggle",
  tornado: "tornado",
  торнадо: "tornado",
  смерч: "tornado",
  cyclone: "cyclone",
  циклон: "cyclone",
  ураган: "cyclone",
  thunderstorm: "thunderstorm",
  гроза: "thunderstorm",
  ливень: "thunderstorm",
  squall: "squall",
  шквал: "squall",
  supercell: "supercell",
  суперячейка: "supercell",
};

function applyToggle(command, rawArg, player) {
  const argKey = String(rawArg || "").trim().toLowerCase();
  let ids = null;
  if (argKey === "all" || argKey === "все" || argKey === "всё") {
    ids = DISASTER_IDS.slice();
  } else {
    const mapped = CMD_ALIASES[argKey];
    if (mapped && DISASTERS[mapped]) ids = [mapped];
  }
  if (!ids) {
    reply(player, "§cУкажи бедствие: tornado, cyclone, thunderstorm, squall, supercell (или all).");
    return;
  }
  for (const id of ids) {
    let value;
    if (command === "enable") value = true;
    else if (command === "disable") value = false;
    else value = !isEnabled(id);
    writeSetting(id, value);
  }
  applySettingChange();
  for (const id of ids) {
    reply(player, "§7" + DISASTERS[id].label + ": " + (isEnabled(id) ? "§aвключено" : "§cвыключено"));
  }
}

function handleCommand(rawCmd, rawArg, player) {
  const key = String(rawCmd || "").trim().toLowerCase();
  const cmd = CMD_ALIASES[key];
  if (!cmd) {
    reply(player, "§cНеизвестная команда «" + key + "». Введи: §e/scriptevent nd help");
    return;
  }
  if (cmd === "help") {
    sendHelp(player);
  } else if (cmd === "menu") {
    if (!player) {
      reply(player, "§cМеню может открыть только игрок.");
      return;
    }
    showMainMenu(player);
  } else if (cmd === "give") {
    if (!player) {
      reply(player, "§cПульт может получить только игрок.");
      return;
    }
    const result = giveRemote(player);
    if (result === "given") reply(player, "§aПульт выдан в инвентарь.");
    else if (result === "already") reply(player, "§7Пульт уже у тебя в инвентаре.");
    else if (result === "full") reply(player, "§cВ инвентаре нет свободного места.");
    else reply(player, "§cНе удалось выдать пульт.");
  } else if (cmd === "status") {
    for (const l of statusLines()) reply(player, l);
  } else if (DISASTERS[cmd]) {
    launchNow(cmd, player);
  } else if (cmd === "stop") {
    if (S.state === "idle") reply(player, "§7Сейчас нет активного бедствия.");
    else stopCurrent(true);
  } else if (cmd === "on") {
    writeSetting("enabled", true);
    applySettingChange();
    reply(player, "§aАддон включён. Следующее бедствие: " + statusLines()[statusLines().length - 1]);
  } else if (cmd === "off") {
    writeSetting("enabled", false);
    applySettingChange();
    reply(player, "§cАддон выключен. Автоматические бедствия не запускаются.");
  } else if (cmd === "reset") {
    clearSettings();
    applySettingChange();
    reply(player, "§aНастройки сброшены к стандартным (как в config.js).");
  } else if (cmd === "enable" || cmd === "disable" || cmd === "toggle") {
    applyToggle(cmd, rawArg, player);
  }
}

system.afterEvents.scriptEventReceive.subscribe((ev) => {
  try {
    const id = String(ev.id || "").toLowerCase();
    const player =
      ev.sourceEntity && ev.sourceEntity.typeId === "minecraft:player" ? ev.sourceEntity : undefined;
    if (id === "nd") {
      const raw = String(ev.message || "").trim();
      const parts = raw.split(/\s+/);
      handleCommand(parts[0] || "help", parts.slice(1).join(" "), player);
    } else if (id.indexOf("nd:") === 0) {
      handleCommand(id.slice(3), String(ev.message || "").trim(), player);
    }
  } catch (e) {
    console.warn("[NaturalDisasters] command: " + e);
  }
});

// ============================================================================
//  Приборы: радар, анемометр, барометр, термометр, гигрометр
// ============================================================================

function windDegrees() {
  return (((S.atmosphere.windDir / TAU) * 360) + 360) % 360;
}

function radarMapAt(px, pz) {
  const size = 9;
  const half = Math.floor(size / 2);
  const cells = [];
  for (let z = 0; z < size; z++) {
    const row = [];
    for (let x = 0; x < size; x++) row.push(".");
    cells.push(row);
  }
  // циклон
  if (S.cyclone) {
    const ccx = Math.round(S.cyclone.x - px) + half;
    const ccz = Math.round(S.cyclone.z - pz) + half;
    if (ccx >= 0 && ccx < size && ccz >= 0 && ccz < size) cells[ccz][ccx] = "C";
  }
  // торнадо
  for (const t of S.tornadoes) {
    const tx = Math.round(t.x - px) + half;
    const tz = Math.round(t.z - pz) + half;
    if (tx >= 0 && tx < size && tz >= 0 && tz < size) cells[tz][tx] = "T";
  }
  // фронт по ветру: линия через центр
  const frontAngle = S.atmosphere.windDir;
  for (let i = -half; i <= half; i++) {
    const fx = Math.round(Math.cos(frontAngle) * i);
    const fz = Math.round(Math.sin(frontAngle) * i);
    const x = half + fx;
    const z = half + fz;
    if (x >= 0 && x < size && z >= 0 && z < size && cells[z][x] === ".") cells[z][x] = "F";
  }
  // дождь/осадки: если шторм активен, помечаем случайные клетки
  if (S.state === "active") {
    for (let i = 0; i < 18; i++) {
      const x = Math.floor(Math.random() * size);
      const z = Math.floor(Math.random() * size);
      if (cells[z][x] === ".") cells[z][x] = "~";
    }
  }
  cells[half][half] = "P";

  const lines = [];
  lines.push("§bПогодный радар — метеокарта района");
  lines.push("§7Легенда: P игрок, T торнадо, C циклон, F фронт, ~ осадки");
  for (let z = 0; z < size; z++) {
    let row = "";
    for (let x = 0; x < size; x++) {
      const c = cells[z][x];
      if (c === "T") row += "§cT§r";
      else if (c === "C") row += "§9C§r";
      else if (c === "F") row += "§eF§r";
      else if (c === "~") row += "§b~§r";
      else if (c === "P") row += "§aP§r";
      else row += "§7.§r";
      row += " ";
    }
    lines.push(row);
  }
  const f = sampleField(player.location.x, player.location.z);
  lines.push("§7Ветер: " + (((f.windDir / TAU) * 360 + 360) % 360).toFixed(0) + "°, влажность " + Math.round(f.humidity * 100) + "%");
  return lines.join("\n");
}

async function showRadar(player) {
  if (!isValidPlayer(player)) return;
  const form = new ActionFormData();
  form.title("§bПогодный радар");
  form.body(radarMapAt(player.location.x, player.location.z));
  form.button("OK");
  try {
    await form.show(player);
  } catch (e) {
    // пропускаем
  }
}

function radarKey(loc, dimId) {
  return (dimId || "overworld") + "|" + loc.x + "," + loc.y + "," + loc.z;
}

function addRadarBlock(block) {
  try {
    radarBlocks.add(radarKey(block.location, block.dimension.id));
  } catch (e) {}
}

function removeRadarBlock(loc, dimId) {
  radarBlocks.delete(radarKey(loc, dimId));
}

function ensureRadarDisplay(block) {
  try {
    const dim = block.dimension;
    const loc = block.location;
    const above = { x: loc.x, y: loc.y + 1, z: loc.z };
    const signBlock = dim.getBlock(above);
    if (!signBlock) return;
    if (signBlock.typeId !== "minecraft:standing_sign" && signBlock.typeId !== "minecraft:air") return;
    if (signBlock.typeId === "minecraft:air") {
      const perm = BlockPermutation.resolve("minecraft:standing_sign", { ground_sign_direction: 0 });
      signBlock.setPermutation(perm);
    }
    const comp = signBlock.getComponent("minecraft:sign") || signBlock.getComponent("sign");
    if (comp && typeof comp.setText === "function") {
      comp.setText(radarMapAt(loc.x + 0.5, loc.z + 0.5));
      if (typeof comp.setWaxed === "function") comp.setWaxed(true);
    }
  } catch (e) {
    // пропускаем
  }
}

function updateRadarDisplays() {
  const players = overworldPlayers();
  // Раз в 100 тиков ищем радары вокруг игроков, чтобы восстановить список после перезагрузки.
  if (S.tick % 100 === 0) {
    for (const p of players) {
      const dim = overworld();
      const baseX = Math.floor(p.location.x);
      const baseZ = Math.floor(p.location.z);
      const baseY = Math.floor(p.location.y);
      for (let dx = -32; dx <= 32; dx++) {
        for (let dz = -32; dz <= 32; dz++) {
          for (let dy = -2; dy <= 3; dy++) {
            const b = safeBlock(dim, baseX + dx, baseY + dy, baseZ + dz);
            if (b && b.typeId === "nd:weather_radar") addRadarBlock(b);
          }
        }
      }
    }
  }
  // Обновляем таблички над всеми известными радарами.
  for (const key of [...radarBlocks]) {
    const parts = key.split("|");
    if (parts.length !== 2) { radarBlocks.delete(key); continue; }
    const coords = parts[1].split(",");
    if (coords.length !== 3) { radarBlocks.delete(key); continue; }
    const x = Number(coords[0]);
    const y = Number(coords[1]);
    const z = Number(coords[2]);
    const dim = overworld();
    const block = safeBlock(dim, x, y, z);
    if (!block || block.typeId !== "nd:weather_radar") { radarBlocks.delete(key); continue; }
    ensureRadarDisplay(block);
  }
}

function windCardinal(deg) {
  const dirs = ["С", "СВ", "В", "ЮВ", "Ю", "ЮЗ", "З", "СЗ"];
  const idx = Math.round((((deg % 360) + 360) % 360) / 45) % 8;
  return dirs[idx];
}

function showInstrument(player, id) {
  if (!isValidPlayer(player)) return;
  const f = sampleField(player.location.x, player.location.z);
  if (id === "nd:anemometer") {
    const deg = (((f.windDir / TAU) * 360) + 360) % 360;
    const ms = (f.windSpeed * 20).toFixed(1);
    actionbar(player, "§bАнемометр: ветер " + ms + " м/с, " + windCardinal(deg));
    return;
  }
  if (id === "nd:barometer") {
    const a = S.atmosphere;
    const tendency = a.pressureHistory.length > 5 ? f.pressure - a.pressureHistory[0] : 0;
    actionbar(player, "§bБарометр: " + f.pressure.toFixed(1) + " hPa " + (tendency >= 0 ? "+" : "") + tendency.toFixed(1));
    return;
  }
  if (id === "nd:thermometer") {
    actionbar(player, "§bТермометр: " + f.temperature.toFixed(1) + " °C");
    return;
  }
  if (id === "nd:hygrometer") {
    actionbar(player, "§bГигрометр: " + Math.round(f.humidity * 100) + "%");
    return;
  }
}

// ============================================================================
//  События: вход игрока, использование пульта
// ============================================================================

world.afterEvents.playerSpawn.subscribe((ev) => {
  const player = ev.player;
  if (!player) return;
  // Небольшая задержка: экран и инвентарь игрока готовы после загрузки.
  system.runTimeout(() => {
    try {
      greetPlayer(player);
    } catch (e) {
      ndError("greet", e);
    }
  }, 20);
});

world.afterEvents.playerLeave.subscribe((ev) => {
  try {
    const pid = ev.playerId;
    greeted.delete(pid);
    menuOpenedAt.delete(pid);
  } catch (e) {
    // пропускаем
  }
});

const menuOpenedAt = new Map();
const radarBlocks = new Set();

function remoteUse(player) {
  if (!isValidPlayer(player)) return;
  const now = S.tick;
  const last = menuOpenedAt.get(player.id);
  if (last !== undefined && now - last < 10) return; // двойное событие: itemUse + itemUseOn
  menuOpenedAt.set(player.id, now);
  showMainMenu(player);
}

// ПКМ / «использовать» по воздуху.
world.afterEvents.itemUse.subscribe((ev) => {
  try {
    if (!ev.source || !ev.itemStack) return;
    const player = ev.source;
    const id = ev.itemStack.typeId;
    if (isRemoteItem(ev.itemStack)) {
      system.run(() => remoteUse(player));
      return;
    }
    if (id === "nd:anemometer" || id === "nd:barometer" || id === "nd:thermometer" || id === "nd:hygrometer") {
      system.run(() => showInstrument(player, id));
    }
  } catch (e) {
    ndError("itemUse", e);
  }
});

// Нажатие пультом по блоку (на телефоне бывает вместо itemUse).
world.afterEvents.itemUseOn.subscribe((ev) => {
  try {
    if (!ev.source || !isRemoteItem(ev.itemStack)) return;
    const player = ev.source;
    system.run(() => {
      try {
        remoteUse(player);
      } catch (e) {
        ndError("remoteUse", e);
      }
    });
  } catch (e) {
    ndError("itemUseOn", e);
  }
});

world.afterEvents.playerPlaceBlock.subscribe((ev) => {
  try {
    if (ev.block && ev.block.typeId === "nd:weather_radar") addRadarBlock(ev.block);
  } catch (e) {
    ndError("playerPlaceBlock", e);
  }
});

world.afterEvents.blockBreak.subscribe((ev) => {
  try {
    const b = ev.block;
    if (b && b.typeId === "nd:weather_radar") {
      removeRadarBlock(b.location, b.dimension.id);
      const above = b.dimension.getBlock({ x: b.location.x, y: b.location.y + 1, z: b.location.z });
      if (above && above.typeId === "minecraft:standing_sign") above.setPermutation(BlockPermutation.resolve("minecraft:air"));
    }
  } catch (e) {
    ndError("blockBreak", e);
  }
});

world.afterEvents.playerInteractWithBlock.subscribe((ev) => {
  try {
    const id = ev.block.typeId;
    if (id !== "nd:anemometer" && id !== "nd:barometer" && id !== "nd:thermometer" && id !== "nd:hygrometer") return;
    const player = ev.player;
    system.run(() => {
      try {
        showInstrument(player, id);
      } catch (e) {
        ndError("showInstrument", e);
      }
    });
  } catch (e) {
    ndError("playerInteractWithBlock", e);
  }
});

// ============================================================================
//  Главный цикл (20 тиков = 1 секунда)
// ============================================================================

let startupTicks = 0;

system.runInterval(() => {
  S.tick++;
  startupTicks++;
  try {
    if (S.tick % C.ATMOSPHERE_UPDATE_TICKS === 0) updateAtmosphere();
    tickWeatherSimulation();
    if (S.tick % 20 === 0) updateRadarDisplays();
    // Очистка старых облачных сущностей после перезагрузки скрипта.
    if (startupTicks === 5) {
      cleanupCloudEntities();
    }
    // Если игрок уже был в мире в момент загрузки скрипта — приветствуем его.
    if (startupTicks === 40) {
      for (const p of world.getAllPlayers()) greetPlayer(p);
    }
    if (!modEnabled()) return;
    if (S.state === "idle") schedulerTick();
    else if (S.state === "warning") warningTick();
    else if (S.state === "active") activeTick();
  } catch (e) {
    ndError("main", e);
  }
}, 1);

// Регистрация кастомных компонентов (надёжный путь для телефонов).
try {
  system.beforeEvents.startup.subscribe((initEvent) => {
    try {
      initEvent.itemComponentRegistry.registerCustomComponent("nd:remote", {
        onUse(event) {
          try {
            const player = event.source;
            if (player) {
              system.run(() => {
                try {
                  remoteUse(player);
                } catch (e) {
                  ndError("nd:remote onUse", e);
                }
              });
            }
          } catch (e) {
            ndError("nd:remote onUse", e);
          }
        },
      });
      initEvent.blockComponentRegistry.registerCustomComponent("nd:instrument", {
        onPlayerInteract(event) {
          try {
            const player = event.player;
            const block = event.block;
            if (player && block) {
              system.run(() => {
                try {
                  showInstrument(player, block.typeId);
                } catch (e) {
                  ndError("nd:instrument interact", e);
                }
              });
            }
          } catch (e) {
            ndError("nd:instrument interact", e);
          }
        },
      });
    } catch (e) {
      ndError("register components", e);
    }
  });
} catch (e) {
  ndError("startup subscribe", e);
}

console.log("[NaturalDisasters] loaded 2.6: " + DISASTER_IDS.join(", "));
