// ============================================================================
//  NATURAL DISASTERS — главный скрипт (Bedrock Script API, @minecraft/server 1.17.0)
// ----------------------------------------------------------------------------
//  Раз в несколько игровых дней запускает случайное бедствие:
//  торнадо, циклон, сильную грозу, метеоритный дождь или землетрясение.
//  Все настройки — в файле config.js рядом с этим файлом.
// ============================================================================

import { world, system, WeatherType, EntityDamageCause } from "@minecraft/server";
import * as C from "./config.js";

const TAU = Math.PI * 2;
const OVERWORLD = "minecraft:overworld";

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

function particle(dim, name, loc) {
  try {
    dim.spawnParticle(name, loc);
  } catch (e) {
    // частица недоступна — пропускаем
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
//  Состояние аддона
// ============================================================================

const S = {
  tick: 0,
  state: "idle", // "idle" | "warning" | "active"
  current: null, // id активного бедствия
  timer: 0, // тиков до конца предупреждения или бедствия
  nextDay: null, // игровой день, когда случится следующее бедствие
  tornado: null,
  cyclone: null,
  meteor: null,
  quake: null,
  nextLightningTick: 0, // для грозы
  nextWeatherTick: 0, // для грозы
};

// ============================================================================
//  ТОРНАДО
// ============================================================================

function startTornado() {
  const dim = overworld();
  const player = pick(overworldPlayers());
  if (!player) return;
  const angle = Math.random() * TAU;
  const dist = C.TORNADO_START_DISTANCE;
  const x = Math.floor(player.location.x + Math.sin(angle) * dist);
  const z = Math.floor(player.location.z + Math.cos(angle) * dist);
  const gy = topY(dim, x, z);
  S.tornado = {
    x: x + 0.5,
    z: z + 0.5,
    y: (gy === undefined ? player.location.y : gy) + 1,
    // летит сначала в сторону игрока
    angle: angle + Math.PI,
  };
}

function tickTornado() {
  const t = S.tornado;
  if (!t) return;
  const dim = overworld();

  // --- поворот к ближайшему игроку ---
  let target = null;
  let best = Infinity;
  for (const p of overworldPlayers()) {
    const dx = p.location.x - t.x;
    const dz = p.location.z - t.z;
    const d2 = dx * dx + dz * dz;
    if (d2 < best) {
      best = d2;
      target = p;
    }
  }
  if (target) {
    const want = Math.atan2(target.location.x - t.x, target.location.z - t.z);
    let diff = want - t.angle;
    while (diff > Math.PI) diff -= TAU;
    while (diff < -Math.PI) diff += TAU;
    const maxTurn = C.TORNADO_TURN_SPEED * (0.3 + C.TORNADO_CHASE);
    t.angle += clamp(diff * 0.05, -maxTurn, maxTurn);
  }
  t.angle += (Math.random() - 0.5) * 0.03;

  // --- движение ---
  t.x += Math.sin(t.angle) * C.TORNADO_SPEED;
  t.z += Math.cos(t.angle) * C.TORNADO_SPEED;
  const gy = topY(dim, t.x, t.z);
  if (gy !== undefined) t.y = gy + 1;

  // --- ломаем слабые блоки вокруг воронки ---
  for (let i = 0; i < C.TORNADO_BLOCKS_PER_TICK; i++) {
    const a = Math.random() * TAU;
    const r = Math.sqrt(Math.random()) * C.TORNADO_RADIUS;
    const bx = Math.floor(t.x + Math.cos(a) * r);
    const bz = Math.floor(t.z + Math.sin(a) * r);
    const by = Math.floor(t.y) + randInt(0, C.TORNADO_HEIGHT);
    const b = safeBlock(dim, bx, by, bz);
    if (!b || !isTornadoBreakable(b.typeId)) continue;
    try {
      b.setType("minecraft:air");
      if (Math.random() < 0.6) {
        particle(dim, "minecraft:basic_smoke_particle", { x: bx + 0.5, y: by + 0.5, z: bz + 0.5 });
      }
    } catch (e) {
      // блок в незагруженном чанке — пропускаем
    }
  }

  // --- засасываем, крутим и поднимаем сущностей ---
  let entities = [];
  try {
    entities = dim.getEntities({
      location: { x: t.x, y: t.y + 2, z: t.z },
      maxDistance: C.TORNADO_PULL_RADIUS,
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
    const k = clamp(1 - dist / C.TORNADO_PULL_RADIUS, 0, 1); // 1 в центре, 0 на краю
    if (k <= 0) continue;

    // направление к центру воронки
    let nx;
    let nz;
    if (dist > 0.01) {
      nx = -ex / dist;
      nz = -ez / dist;
    } else {
      nx = Math.random() - 0.5;
      nz = Math.random() - 0.5;
    }
    // закрутка по кругу вокруг центра
    const swirlX = -nz;
    const swirlZ = nx;
    const pull = C.TORNADO_PULL_STRENGTH * k;
    const hx = nx * pull + swirlX * pull * 0.8;
    const hz = nz * pull + swirlZ * pull * 0.8;
    // поднимаем, только пока сущность ниже верха воронки
    const inFunnel = e.location.y < t.y + C.TORNADO_HEIGHT;
    const lift = inFunnel ? C.TORNADO_LIFT_STRENGTH * k : -0.02;
    pushEntity(e, hx, hz, lift);

    if (e.typeId === "minecraft:player" && C.TORNADO_SLOW_FALLING && k > 0.25) {
      try {
        e.addEffect("slow_falling", 60, { amplifier: 0, showParticles: false });
      } catch (err) {
        // эффект не применился — пропускаем
      }
    }
    if (hurtNow && k > 0.35) {
      try {
        e.applyDamage(C.TORNADO_DAMAGE, { cause: EntityDamageCause.contact });
      } catch (err) {
        // сущность защищена от урона — пропускаем
      }
    }
  }

  // --- частицы и звук ---
  if (S.tick % 2 === 0) {
    for (let i = 0; i < 6; i++) {
      const a = Math.random() * TAU;
      const r = Math.sqrt(Math.random()) * C.TORNADO_RADIUS;
      particle(dim, "minecraft:basic_smoke_particle", {
        x: t.x + Math.cos(a) * r,
        y: t.y + Math.random() * C.TORNADO_HEIGHT,
        z: t.z + Math.sin(a) * r,
      });
    }
    // пыль у земли вокруг воронки
    for (let i = 0; i < 2; i++) {
      const a = Math.random() * TAU;
      const r = C.TORNADO_RADIUS + Math.random() * 3;
      particle(dim, "minecraft:campfire_smoke_particle", {
        x: t.x + Math.cos(a) * r,
        y: t.y + 0.3,
        z: t.z + Math.sin(a) * r,
      });
    }
  }
  if (S.tick % 10 === 0) {
    sound("mob.enderdragon.flap", { x: t.x, y: t.y + 4, z: t.z }, 1.6, 0.45);
  }
}

function endTornado() {
  S.tornado = null;
}

// ============================================================================
//  АНОМАЛЬНЫЙ ЦИКЛОН / УРАГАН
// ============================================================================

function startCyclone() {
  setWeather(WeatherType.Thunder, Math.max(200, S.timer + 100));
  S.cyclone = {
    angle: Math.random() * TAU,
    gustEndTick: 0,
    nextGustTick: S.tick + randInt(5, 10) * 20,
    nextLightningTick: S.tick + 60,
    nextWeatherTick: S.tick + 100,
    leafBudget: 0,
  };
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
        particle(dim, "minecraft:basic_smoke_particle", { x: x + 0.5, y: gy + 0.5, z: z + 0.5 });
      }
      return true;
    } catch (e) {
      return false;
    }
  }
  return false;
}

function tickCyclone() {
  const c = S.cyclone;
  if (!c) return;
  const dim = overworld();
  const players = overworldPlayers();
  if (players.length === 0) return;

  // ветер медленно меняет направление
  c.angle += (Math.random() - 0.5) * 0.02;
  const wx = Math.sin(c.angle);
  const wz = Math.cos(c.angle);

  // порывы
  if (S.tick >= c.nextGustTick) {
    c.gustEndTick = S.tick + 60;
    c.nextGustTick = S.tick + Math.round(C.CYCLONE_GUST_INTERVAL_SECONDS * 20);
    for (const p of players) actionbar(p, "§bПорыв ветра!");
  }
  const gusting = S.tick < c.gustEndTick;
  const strength = gusting ? C.CYCLONE_GUST_STRENGTH : C.CYCLONE_WIND_STRENGTH;

  // --- ветер толкает игрока и мобов (каждые 2 тика) ---
  if (S.tick % 2 === 0) {
    for (const p of players) {
      let entities = [];
      try {
        entities = dim.getEntities({
          location: p.location,
          maxDistance: C.CYCLONE_WIND_RADIUS,
          excludeTypes: ["minecraft:item", "minecraft:xp_orb"],
        });
      } catch (e) {
        entities = [];
      }
      for (const e of entities) {
        if (!e.isValid()) continue;
        if (e.typeId === "minecraft:player" && !canBeHurt(e)) continue;
        const s = strength * rand(0.8, 1.2);
        pushEntity(e, wx * s, wz * s, gusting ? 0.012 : 0);
      }
    }
  }

  // --- тёмное небо, ливень и гром (погода «Thunder») ---
  if (S.tick >= c.nextWeatherTick) {
    c.nextWeatherTick = S.tick + 100;
    setWeather(WeatherType.Thunder, Math.max(200, S.timer + 100));
  }

  // --- молнии ---
  if (S.tick >= c.nextLightningTick) {
    c.nextLightningTick =
      S.tick +
      randInt(C.CYCLONE_LIGHTNING_INTERVAL_MIN_SECONDS, C.CYCLONE_LIGHTNING_INTERVAL_MAX_SECONDS) * 20;
    strikeLightning(players, C.CYCLONE_LIGHTNING_RADIUS_MIN, C.CYCLONE_LIGHTNING_RADIUS_MAX);
  }

  // --- ветер срывает листву и траву ---
  c.leafBudget += (C.CYCLONE_LEAVES_PER_SECOND * players.length) / 20;
  let guard = 0;
  while (c.leafBudget >= 1 && guard < 6) {
    c.leafBudget -= 1;
    guard++;
    breakCycloneBlock(dim, pick(players), C.CYCLONE_LEAVES_RADIUS);
  }
  if (c.leafBudget > 10) c.leafBudget = 10;

  // --- частицы и звук ---
  if (S.tick % 3 === 0) {
    for (const p of players) {
      const a = Math.random() * TAU;
      const r = rand(2, 10);
      const x = p.location.x + Math.cos(a) * r;
      const z = p.location.z + Math.sin(a) * r;
      particle(dim, "minecraft:basic_smoke_particle", {
        x: x,
        y: p.location.y + rand(0.5, 3),
        z: z,
      });
      particle(dim, "minecraft:basic_smoke_particle", {
        x: x + wx * 2.5,
        y: p.location.y + rand(0.5, 3),
        z: z + wz * 2.5,
      });
    }
  }
  if (S.tick % 40 === 0) {
    for (const p of players) {
      sound("mob.enderdragon.flap", p.location, gusting ? 1.2 : 0.7, gusting ? 0.5 : 0.75);
    }
  }
}

function endCyclone() {
  S.cyclone = null;
  clearWeather();
}

// ============================================================================
//  СИЛЬНЫЙ ЛИВЕНЬ С ГРОЗАМИ
// ============================================================================

function startThunderstorm() {
  setWeather(WeatherType.Thunder, Math.max(200, S.timer + 100));
  S.nextLightningTick = S.tick + 20;
  S.nextWeatherTick = S.tick + 100;
}

function tickThunderstorm() {
  const players = overworldPlayers();
  if (players.length === 0) return;

  if (S.tick >= S.nextWeatherTick) {
    S.nextWeatherTick = S.tick + 100;
    setWeather(WeatherType.Thunder, Math.max(200, S.timer + 100));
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
  if (S.tick >= m.nextSpawnTick && m.list.length < 3) {
    m.nextSpawnTick = S.tick + Math.round(C.METEOR_INTERVAL_SECONDS * 20);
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
    particle(dim, "minecraft:basic_flame_particle", { x: f.x, y: y, z: f.z });
    particle(dim, "minecraft:basic_smoke_particle", {
      x: f.x + rand(-0.3, 0.3),
      y: y + 0.6,
      z: f.z + rand(-0.3, 0.3),
    });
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
      particle(dim, "minecraft:basic_smoke_particle", { x: c.x + 0.5, y: c.y + 0.6, z: c.z + 0.5 });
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
        particle(dim, "minecraft:basic_smoke_particle", {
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
    name: "§cТОРНАДО",
    warn: "§cВнимание! К вам приближается ТОРНАДО! Спрячьтесь под землёй или бегите в сторону.",
    start: "§cТорнадо коснулось земли! Оно ломает деревья и засасывает всё вокруг.",
    end: "§aТорнадо утихло. Можно выдохнуть.",
    enabled: () => C.TORNADO_ENABLED,
    weight: () => C.TORNADO_WEIGHT,
    duration: () => C.TORNADO_DURATION_SECONDS,
    startFn: startTornado,
    tickFn: tickTornado,
    endFn: endTornado,
  },
  cyclone: {
    name: "§9ЦИКЛОН",
    warn: "§9Внимание! Приближается аномальный ЦИКЛОН! Будет сильный ветер, ливень и молнии.",
    start: "§9Циклон обрушился на мир! Ветер срывает листву, небо потемнело.",
    end: "§aЦиклон ушёл. Погода проясняется.",
    enabled: () => C.CYCLONE_ENABLED,
    weight: () => C.CYCLONE_WEIGHT,
    duration: () => C.CYCLONE_DURATION_SECONDS,
    startFn: startCyclone,
    tickFn: tickCyclone,
    endFn: endCyclone,
  },
  thunderstorm: {
    name: "§eСИЛЬНАЯ ГРОЗА",
    warn: "§eВнимание! Приближается сильная гроза с частыми молниями! Не стойте на открытом месте.",
    start: "§eГроза началась! Молнии бьют рядом, ливень стеной.",
    end: "§aГроза прошла. Погода проясняется.",
    enabled: () => C.THUNDERSTORM_ENABLED,
    weight: () => C.THUNDERSTORM_WEIGHT,
    duration: () => C.THUNDERSTORM_DURATION_SECONDS,
    startFn: startThunderstorm,
    tickFn: tickThunderstorm,
    endFn: endThunderstorm,
  },
  meteor: {
    name: "§6МЕТЕОРИТНЫЙ ДОЖДЬ",
    warn: "§6Внимание! С неба летят МЕТЕОРИТЫ! Держитесь подальше от мест падения.",
    start: "§6Метеоритный дождь начался! Смотрите в небо и не стойте под ударом.",
    end: "§aМетеоритный дождь закончился.",
    enabled: () => C.METEOR_ENABLED,
    weight: () => C.METEOR_WEIGHT,
    duration: () => C.METEOR_DURATION_SECONDS,
    startFn: startMeteorShower,
    tickFn: tickMeteorShower,
    endFn: endMeteorShower,
  },
  earthquake: {
    name: "§7ЗЕМЛЕТРЯСЕНИЕ",
    warn: "§7Внимание! Земля дрожит — начинается ЗЕМЛЕТРЯСЕНИЕ! Отойдите от деревьев и построек.",
    start: "§7Землетрясение началось! Земля трескается и шатает всё вокруг.",
    end: "§aЗемлетрясение закончилось.",
    enabled: () => C.EARTHQUAKE_ENABLED,
    weight: () => C.EARTHQUAKE_WEIGHT,
    duration: () => C.EARTHQUAKE_DURATION_SECONDS,
    startFn: startEarthquake,
    tickFn: tickEarthquake,
    endFn: endEarthquake,
  },
};

const DISASTER_IDS = Object.keys(DISASTERS);

// ============================================================================
//  Планировщик: ожидание -> предупреждение -> бедствие -> ожидание ...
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

function startWarning(id) {
  S.state = "warning";
  S.current = id;
  S.timer = clamp(Math.round(C.WARNING_SECONDS), 3, 60) * 20;
  const d = DISASTERS[id];
  msg(d.warn);
  for (const p of overworldPlayers()) {
    title(p, d.name, "§eЧерез " + Math.round(C.WARNING_SECONDS) + " сек.", 60);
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
    title(p, d.name, "§7Бедствие началось!", 40);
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
  S.tornado = null;
  S.cyclone = null;
  S.meteor = null;
  S.quake = null;
  const minD = Math.max(1, Math.round(C.DAYS_BETWEEN_MIN));
  const maxD = Math.max(minD, Math.round(C.DAYS_BETWEEN_MAX));
  S.nextDay = world.getDay() + randInt(minD, maxD);
}

function schedulerTick() {
  if (S.tick % 20 !== 0) return; // проверяем раз в секунду
  const players = overworldPlayers();
  if (players.length === 0) return;
  const day = world.getDay();
  if (S.nextDay === null) S.nextDay = day + Math.max(0, Math.round(C.FIRST_DELAY_DAYS));
  if (day < S.nextDay) return;
  if (world.getTimeOfDay() < C.DAY_START_TICK) return;
  const id = chooseDisaster();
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
        actionbar(p, d.name + " §7через §e" + sec + " §7сек.");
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

// ============================================================================
//  Главный цикл (20 тиков = 1 секунда)
// ============================================================================

system.runInterval(() => {
  S.tick++;
  if (!C.MOD_ENABLED) return;
  try {
    if (S.state === "idle") schedulerTick();
    else if (S.state === "warning") warningTick();
    else if (S.state === "active") activeTick();
  } catch (e) {
    console.warn("[NaturalDisasters] main: " + e);
  }
}, 1);

console.log("[NaturalDisasters] loaded: " + DISASTER_IDS.join(", "));
