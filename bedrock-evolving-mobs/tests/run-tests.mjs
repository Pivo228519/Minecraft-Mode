// Тесты «Эволюции мобов» 1.0.0 на заглушке @minecraft/server 2.12.0.
// Запуск из папки bedrock-evolving-mobs:
//   node --experimental-loader ./tests/loader.mjs ./tests/run-tests.mjs

import assert from "node:assert/strict";
import {
  state,
  advance,
  resetWorld,
  addPlayer,
  addMob,
  setBlock,
  blockType,
  triggerSpawn,
  triggerEntityDie,
  triggerItemUse,
  triggerScriptEvent,
  ItemStack,
  hasMessage,
  countMessages,
} from "./stubs/server.mjs";
import * as C from "../EvolvingMobs_BP/scripts/config.js";
import * as L from "../EvolvingMobs_BP/scripts/logic.js";

let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log("PASS  " + name);
  } catch (error) {
    failed++;
    console.error("FAIL  " + name);
    console.error(error && error.stack ? error.stack : error);
  }
}

function setLevel(level) {
  triggerScriptEvent("evolving_mobs:set_level", String(level));
  state.messages.length = 0;
}

function progress() {
  return state.worldProps.get(C.PROGRESS_PROPERTY);
}

// ============================================================================
//  Восстановление эволюции из свойств мира (как после перезапуска)
// ============================================================================

state.worldProps.set(C.PROGRESS_PROPERTY, 250);
state.worldProps.set(C.LEVEL_PROPERTY, 1);
state.worldProps.set(C.LAST_NIGHT_PROPERTY, 2);
await import("../EvolvingMobs_BP/scripts/main.js");

await test("восстановление: 250 очков из свойств мира дают уровень 3, уровень пересчитан и сохранён", () => {
  resetWorld();
  state.worldProps.set(C.PROGRESS_PROPERTY, 250);
  state.worldProps.set(C.LEVEL_PROPERTY, 1);
  const player = addPlayer("restore", { x: 0, y: 64, z: 0 });
  triggerSpawn(player);
  assert.ok(hasMessage("Скрипт загружен"), "нет приветствия");
  assert.ok(hasMessage("Версия аддона " + C.ADDON_VERSION));
  assert.ok(hasMessage("API @minecraft/server " + C.API_VERSION));
  assert.ok(hasMessage("Уровень мира: 3"), "уровень должен быть пересчитан из очков");
  assert.equal(state.worldProps.get(C.LEVEL_PROPERTY), 3, "уровень сохранён в мире");
  assert.equal(state.worldProps.get(C.PROGRESS_PROPERTY), 250, "очки сохранены");
  assert.equal(countMessages("Скрипт загружен"), 1, "одно приветствие");
});

// ============================================================================
//  Чистая логика
// ============================================================================

await test("логика: уровни мира по порогам, следующие пороги, очки за время, ночь", () => {
  assert.deepEqual(C.LEVEL_THRESHOLDS, [0, 40, 100, 240, 500]);
  assert.equal(C.MAX_WORLD_LEVEL, 4);
  assert.equal(L.levelForPoints(0), 0);
  assert.equal(L.levelForPoints(39), 0);
  assert.equal(L.levelForPoints(40), 1);
  assert.equal(L.levelForPoints(99), 1);
  assert.equal(L.levelForPoints(100), 2);
  assert.equal(L.levelForPoints(239), 2);
  assert.equal(L.levelForPoints(240), 3);
  assert.equal(L.levelForPoints(499), 3);
  assert.equal(L.levelForPoints(500), 4);
  assert.equal(L.levelForPoints(100000), 4);
  assert.equal(L.levelForPoints(-5), 0);
  assert.equal(L.levelForPoints(NaN), 0);
  assert.equal(L.levelForPoints("250"), 3);

  assert.equal(L.pointsForNextLevel(0), 40);
  assert.equal(L.pointsForNextLevel(1), 100);
  assert.equal(L.pointsForNextLevel(3), 500);
  assert.equal(L.pointsForNextLevel(4), undefined);

  assert.deepEqual(L.timePoints(399, 400), { points: 0, rest: 399 });
  assert.deepEqual(L.timePoints(400, 400), { points: 1, rest: 0 });
  assert.deepEqual(L.timePoints(1250, 400), { points: 3, rest: 50 });
  assert.deepEqual(L.timePoints(-10, 400), { points: 0, rest: 0 });

  assert.equal(L.normalizePoints(12.9), 12);
  assert.equal(L.normalizePoints(-3), 0);
  assert.equal(L.normalizePoints("x"), 0);

  assert.equal(L.isNight(0), false);
  assert.equal(L.isNight(12000), false);
  assert.equal(L.isNight(13000), true);
  assert.equal(L.isNight(18000), true);
  assert.equal(L.isNight(22999), true);
  assert.equal(L.isNight(23000), false);
  assert.equal(L.isNight(24000), false);
});

await test("логика: ранги по уровню мира, постоянный ранг моба, метки в имени", () => {
  assert.equal(L.worldRankForLevel(0), 0);
  assert.equal(L.worldRankForLevel(1), 1);
  assert.equal(L.worldRankForLevel(2), 2);
  assert.equal(L.worldRankForLevel(3), 2);
  assert.equal(L.worldRankForLevel(4), 3);
  assert.equal(L.worldRankForLevel(99), 3);

  assert.equal(L.rankForEntity(0, "mob1"), 0, "на нулевом уровне ранг всегда 0");
  for (let i = 0; i < 200; i++) {
    const id = "mob-" + i;
    const rank = L.rankForEntity(4, id);
    assert.equal(L.rankForEntity(4, id), rank, "ранг моба постоянен");
    assert.ok(rank >= 3 && rank <= 3, "максимальный уровень даёт ранг 3");
    const low = L.rankForEntity(1, id);
    assert.ok(low >= 1 && low <= 2, "уровень 1 даёт ранг 1 или 2");
  }

  assert.equal(L.readRank(2), 2);
  assert.equal(L.readRank(9), 3);
  assert.equal(L.readRank(-1), 0);
  assert.equal(L.readRank(undefined), undefined);
  assert.equal(L.readRank("2"), undefined);

  assert.equal(L.rankLabel(0), "Р0");
  assert.equal(L.rankLabel(3), "Р3");
  assert.equal(L.mobDisplayName("minecraft:zombie", 2), "Зомби Р2");
  const tag = L.rankedNameTag("minecraft:skeleton", 3);
  assert.ok(tag.includes("Скелет"));
  assert.ok(tag.includes("[Р3]"));
  assert.ok(L.rankedNameTag("minecraft:creeper", 1, true).includes("Армия ночи"));
});

await test("логика: кулдауны действий", () => {
  assert.equal(L.isCooldownOver(undefined, 100, 20), true);
  assert.equal(L.isCooldownOver(100, 100, 20), false);
  assert.equal(L.isCooldownOver(100, 119, 20), false);
  assert.equal(L.isCooldownOver(100, 120, 20), true);
  assert.equal(L.isCooldownOver(100, 100, 0), true);
});

await test("логика: упреждение скелета и вектор стрелы", () => {
  const shooter = { x: 0, y: 65, z: 0 };
  const still = { x: 10, y: 64, z: 0 };
  const aimStill = L.leadPoint(shooter, still, { x: 0, y: 0, z: 0 }, 2.0, 0.05);
  assert.ok(Math.abs(aimStill.x - 10) < 1e-9, "неподвижная цель: без сдвига по X");
  const flight = Math.sqrt(100 + 1) / 2.0;
  assert.ok(
    Math.abs(aimStill.y - (64 + 0.5 * 0.05 * flight * flight)) < 1e-6,
    "поправка на падение стрелы"
  );

  const moving = L.leadPoint(shooter, still, { x: 0.2, y: 0, z: 0.1 }, 2.0, 0);
  assert.ok(moving.x > 10, "стрела идёт вперёд по ходу цели");
  assert.ok(moving.z > 0, "учтено движение по Z");
  assert.ok(moving.x < 12, "упреждение разумное, не бесконечное");

  const zero = L.leadPoint(shooter, still, { x: 1, y: 0, z: 0 }, 0, 0);
  assert.deepEqual(zero, still);

  const shot = L.aimVelocity({ x: 0, y: 65, z: 0 }, { x: 10, y: 65, z: 0 }, 2);
  assert.ok(Math.abs(shot.x - 2) < 1e-9);
  assert.equal(shot.y, 0);
  assert.equal(shot.z, 0);
  const length = Math.hypot(shot.x, shot.y, shot.z);
  assert.ok(Math.abs(length - 2) < 1e-9, "длина вектора равна скорости стрелы");
});

await test("логика: цепная реакция криперов — радиус, ранг, глубина и порядок", () => {
  const origin = { id: "a", location: { x: 0, y: 64, z: 0 } };
  const candidates = [
    { id: "b", location: { x: 4, y: 64, z: 0 }, rank: 2 },
    { id: "c", location: { x: 2, y: 64, z: 0 }, rank: 1 },
    { id: "d", location: { x: 1, y: 64, z: 0 }, rank: 0 },
    { id: "e", location: { x: 30, y: 64, z: 0 }, rank: 3 },
    { id: "a", location: { x: 0.1, y: 64, z: 0 }, rank: 3 },
  ];
  const targets = L.chainTargets(origin, candidates, 6, 3, 1);
  assert.deepEqual(targets.map((t) => t.id), ["c", "b"], "нулевой ранг пропущен, порядок по расстоянию");
  assert.equal(L.chainTargets(origin, candidates, 6, 1, 1).length, 1);
  assert.deepEqual(L.chainTargets(origin, candidates, 6, 3, 3), [], "ранг ниже 3 не подрывается");
  assert.deepEqual(L.chainTargets(origin, [], 6, 3, 1), []);
  assert.equal(C.CREEPER_CHAIN_MAX_DEPTH, 3);
  assert.ok(C.CREEPER_CHAIN_DELAY > 0, "между взрывами есть задержка");
});

await test("логика: деревянные преграды, точка появления армии, условия армии", () => {
  assert.equal(L.isBreakableBlock("minecraft:oak_door"), true);
  assert.equal(L.isBreakableBlock("minecraft:dark_oak_fence_gate"), true);
  assert.equal(L.isBreakableBlock("minecraft:bamboo_planks"), true);
  assert.equal(L.isBreakableBlock("minecraft:stone"), false);
  assert.equal(L.isBreakableBlock("minecraft:cobblestone"), false);
  assert.equal(L.isBreakableBlock(undefined), false);

  const point = L.formationPoint({ x: 10, y: 70, z: -10 }, 0, 5);
  assert.ok(Math.abs(point.x - 15) < 1e-9);
  assert.ok(Math.abs(point.z + 10) < 1e-9);
  assert.equal(point.y, 70);
  const point2 = L.formationPoint({ x: 0, y: 64, z: 0 }, Math.PI / 2, 4);
  assert.ok(Math.abs(point2.z - 4) < 1e-9);

  assert.equal(L.armyReady(4, true, undefined, 0, 3600, 4), true);
  assert.equal(L.armyReady(3, true, undefined, 0, 3600, 4), false, "армия только на уровне 4");
  assert.equal(L.armyReady(4, false, undefined, 0, 3600, 4), false, "армия только ночью");
  assert.equal(L.armyReady(4, true, 0, 100, 3600, 4), false, "кулдаун армии");
  assert.equal(L.armyReady(4, true, 0, 3600, 3600, 4), true);
});

await test("логика: тексты состояния и повышения уровня", () => {
  const lore = L.evolutionLore(3, 300);
  assert.ok(lore.some((line) => line.includes("Уровень мира: §f3")));
  assert.ok(lore.some((line) => line.includes("300") && line.includes("500")));
  const maxLore = L.evolutionLore(4, 900);
  assert.ok(maxLore.some((line) => line.includes("максимум")));

  const status = L.evolutionStatusText(1, 45);
  assert.ok(status.includes("Уровень мира 1 из 4"));
  assert.ok(status.includes("45"));
  assert.ok(status.includes("до следующего уровня 55"));
  assert.ok(L.evolutionStatusText(4, 600).includes("прогресс максимальный"));

  assert.ok(L.levelUpText(1, 2).includes("1 → 2"));
});

// ============================================================================
//  Интеграция: нулевой уровень не трогает ванильных мобов
// ============================================================================

await test("уровень 0: мобы без имён, эффектов, прыжков и без изменения блоков", () => {
  resetWorld();
  setLevel(0);
  const player = addPlayer("zero", { x: 0.5, y: 64, z: 0.5 });
  addMob("minecraft:zombie", { x: 0.5, y: 64, z: 2.5 });
  addMob("minecraft:skeleton", { x: 0.5, y: 64, z: 10.5 });
  addMob("minecraft:spider", { x: 1.5, y: 64, z: 2.5 });
  setBlock({ x: 0, y: 64, z: 1 }, "minecraft:oak_door");
  advance(40);

  assert.equal(state.blockEdits.length, 0, "блоки не тронуты");
  assert.equal(state.spawned.length, 0, "стрелы не появляются");
  assert.equal(state.explosions.length, 0);
  for (const mob of state.entities) {
    assert.equal(mob.nameTag, undefined, "на нулевом уровне имени нет");
    assert.equal(mob.effects.length, 0, "эффектов нет");
    assert.equal(mob.impulses.length, 0);
    assert.equal(mob.knockbacks.length, 0);
    assert.equal(mob.getDynamicProperty(C.RANK_PROPERTY), 0, "ранг 0 сохранён на мобе");
  }
  assert.equal(player.messages.filter((text) => text.includes("Эволюция мобов")).length, 0);
});

// ============================================================================
//  Интеграция: зомби
// ============================================================================

await test("зомби ранга 1+: имя с рангом, ранг на мобе, ломает дверь на пути к игроку", () => {
  resetWorld();
  setLevel(3);
  const player = addPlayer("zombie-player", { x: 0.5, y: 64, z: 4.5 });
  const zombie = addMob("minecraft:zombie", { x: 0.5, y: 64, z: 0.5 });
  setBlock({ x: 0, y: 64, z: 2 }, "minecraft:oak_door");
  advance(20);

  assert.equal(blockType({ x: 0, y: 64, z: 2 }), "minecraft:air", "дверь сломана");
  assert.equal(state.blockEdits[0].typeId, "minecraft:air");
  assert.ok(zombie.nameTag && zombie.nameTag.includes("Зомби"), "имя с типом моба");
  assert.ok(zombie.nameTag.includes("[Р" + zombie.getDynamicProperty(C.RANK_PROPERTY) + "]"));
  const rank = zombie.getDynamicProperty(C.RANK_PROPERTY);
  assert.ok(typeof rank === "number" && rank >= 1 && rank <= 3, "ранг записан на мобе");
  assert.ok(state.sounds.some((sound) => sound.id === "random.break"), "звук поломки");
  assert.ok(state.messages.every((message) => !String(message.text).includes("зомби")), "в чат о поломке не пишется");
});

await test("зомби: одна дверь ломается один раз, кулдаун держит частоту", () => {
  resetWorld();
  setLevel(4);
  addPlayer("zombie-cd", { x: 0.5, y: 64, z: 4.5 });
  const zombie = addMob("minecraft:zombie", { x: 0.5, y: 64, z: 0.5 });
  for (let z = 1; z <= 3; z++) {
    for (const y of [64, 65]) setBlock({ x: 0, y, z }, "minecraft:oak_planks");
  }
  advance(20);
  const afterFirst = state.blockEdits.length;
  assert.ok(afterFirst >= 1, "переграда сломана");
  advance(20);
  const afterSecond = state.blockEdits.length;
  assert.ok(afterSecond - afterFirst <= 1, "не больше одной поломки за кулдаун");
  assert.ok(zombie);
});

await test("зомби ранга 3 ставит блок под собой, чтобы перебраться через ров", () => {
  resetWorld();
  setLevel(4);
  addPlayer("bridge-player", { x: 0.5, y: 64, z: 6.5 });
  const zombie = addMob("minecraft:zombie", { x: 0.5, y: 66.5, z: 0.5 });
  // Половицы под мобом нет: под ним воздух.
  advance(20);
  const rank = zombie.getDynamicProperty(C.RANK_PROPERTY);
  if (rank === 3) {
    assert.equal(blockType({ x: 0, y: 65, z: 0 }), C.ZOMBIE_BRIDGE_BLOCK, "блок поставлен под мобом");
    assert.ok(state.blockEdits.some((edit) => edit.typeId === C.ZOMBIE_BRIDGE_BLOCK));
  } else {
    assert.equal(blockType({ x: 0, y: 65, z: 0 }), "minecraft:air", "ранг ниже 3 блоки не ставит");
  }
});

// ============================================================================
//  Интеграция: скелеты
// ============================================================================

await test("скелет ранга 1+ стреляет с упреждением по движущейся цели", () => {
  resetWorld();
  setLevel(3);
  const player = addPlayer("skeleton-player", { x: 0.5, y: 64, z: 0.5 });
  player.velocity = { x: 0.25, y: 0, z: 0 };
  const skeleton = addMob("minecraft:skeleton", { x: 0.5, y: 64, z: 10.5 });
  advance(20);

  const arrows = state.spawned.filter((entity) => entity.typeId === C.SKELETON_ARROW_ID);
  assert.equal(arrows.length, 1, "скелет выпустил стрелу");
  const shot = arrows[0].impulses[0];
  assert.ok(shot, "у стрелы есть скорость");
  assert.ok(shot.z < 0, "стрела летит к игроку");
  assert.ok(shot.x > 0, "учтено движение игрока по X (упреждение)");
  assert.ok(Math.abs(Math.hypot(shot.x, shot.y, shot.z) - C.SKELETON_ARROW_SPEED) < 1e-6);
  assert.ok(skeleton.nameTag.includes("Скелет"));
  assert.ok(state.sounds.some((sound) => sound.id === "random.bow"), "звук выстрела");
});

await test("скелет отступает, если игрок ближе 6 блоков; на ранге 3 стреляет чаще", () => {
  resetWorld();
  setLevel(4);
  const player = addPlayer("skeleton-near", { x: 0.5, y: 64, z: 0.5 });
  const skeleton = addMob("minecraft:skeleton", { x: 0.5, y: 64, z: 3.5 });
  advance(20);
  assert.ok(skeleton.knockbacks.length >= 1, "скелет отступил");
  assert.ok(skeleton.knockbacks[0].horizontalForce.z > 0, "отступление от игрока");

  const cooldowns = C.SKELETON_SHOOT_COOLDOWN;
  assert.ok(cooldowns[3] < cooldowns[2] && cooldowns[2] < cooldowns[1], "на высоком ранге чаще");
  assert.ok(skeleton.getDynamicProperty(C.RANK_PROPERTY) >= 1);
});

// ============================================================================
//  Интеграция: криперы
// ============================================================================

await test("крипер: цепная реакция подрывает соседнего крипера с задержкой", () => {
  resetWorld();
  setLevel(3);
  addPlayer("creeper-player", { x: 20, y: 64, z: 20 });
  const first = addMob("minecraft:creeper", { x: 0.5, y: 64, z: 0.5 });
  const second = addMob("minecraft:creeper", { x: 2.5, y: 64, z: 0.5 });
  const far = addMob("minecraft:creeper", { x: 30.5, y: 64, z: 0.5 });

  triggerEntityDie(first, "entityExplosion");
  assert.equal(state.explosions.length, 0, "взрыв идёт с задержкой, а не сразу");
  advance(C.CREEPER_CHAIN_DELAY + 5);

  assert.equal(state.explosions.length, 1, "сосед взорвался");
  assert.equal(state.explosions[0].radius, C.CREEPER_CHAIN_EXPLOSION_RADIUS);
  assert.deepEqual(state.explosions[0].options, { breaksBlocks: true, causesFire: false });
  assert.equal(second.valid, false, "соседний крипер убран");
  assert.equal(far.valid, true, "дальний крипер не тронут");
});

await test("крипер: взрыв не крипером и взрыв нулевого ранга не запускают цепочку", () => {
  resetWorld();
  setLevel(0);
  const first = addMob("minecraft:creeper", { x: 0.5, y: 64, z: 0.5 });
  addMob("minecraft:creeper", { x: 2.5, y: 64, z: 0.5 });
  triggerEntityDie(first, "entityExplosion");
  advance(C.CREEPER_CHAIN_DELAY + 5);
  assert.equal(state.explosions.length, 0, "на нулевом уровне цепочки нет");

  resetWorld();
  setLevel(4);
  const third = addMob("minecraft:creeper", { x: 0.5, y: 64, z: 0.5 });
  addMob("minecraft:creeper", { x: 1.5, y: 64, z: 0.5 });
  triggerEntityDie(third, "entityAttack");
  advance(C.CREEPER_CHAIN_DELAY + 5);
  assert.equal(state.explosions.length, 0, "смерть не от взрыва цепочку не запускает");
});

// ============================================================================
//  Интеграция: пауки
// ============================================================================

await test("паук: ускоряется, прыгает на игрока и на ранге 3 ставит паутину", () => {
  resetWorld();
  setLevel(4);
  const player = addPlayer("spider-player", { x: 0.5, y: 64, z: 0.5 });
  setBlock({ x: 0, y: 63, z: 0 }, "minecraft:stone");
  setBlock({ x: 1, y: 63, z: 0 }, "minecraft:stone");
  const spider = addMob("minecraft:spider", { x: 4.5, y: 64, z: 0.5 });
  advance(20);

  assert.ok(spider.effects.some((effect) => effect.typeId === "speed"), "паук ускорен");
  assert.ok(spider.impulses.length >= 1, "паук прыгнул");
  const rank = spider.getDynamicProperty(C.RANK_PROPERTY);
  assert.equal(rank, 3, "на уровне 4 паук ранга 3");
  const webs = state.blockEdits.filter((edit) => edit.typeId === C.SPIDER_WEB_BLOCK);
  assert.equal(webs.length, 1, "паутина поставлена рядом с целью");
  assert.ok(spider.nameTag.includes("Паук"));
  assert.ok(player);
});

// ============================================================================
//  Интеграция: эволюция мира
// ============================================================================

await test("эволюция: очки растут по времени и сохраняются в свойствах мира", () => {
  resetWorld();
  setLevel(0);
  addPlayer("time-player", { x: 0, y: 64, z: 0 });
  assertEqualsNumber(progress(), 0);
  advance(1200); // 60 тиков цикла -> 3 очка
  assert.equal(progress(), 3, "3 очка за 1200 тиков");
  assert.equal(state.worldProps.get(C.LEVEL_PROPERTY), 0, "уровень пока 0");
  advance(1200);
  assert.equal(progress(), 6, "очки продолжают копиться");
});

await test("эволюция: ночь даёт очки один раз и повышение уровня пишется в чат", () => {
  resetWorld();
  setLevel(1); // 40 очков
  state.timeOfDay = 14000;
  state.day = 7;
  addPlayer("night-player", { x: 0, y: 64, z: 0 });
  advance(20);
  assert.equal(progress(), 50, "ночь дала 10 очков");
  assert.equal(state.worldProps.get(C.LAST_NIGHT_PROPERTY), 7, "ночь запомнена");
  advance(20);
  assert.equal(progress(), 50, "вторая ночь того же дня очков не даёт");

  // 50 очков — это уровень 1, до 2 не хватает; добавим очки убийствами.
  for (let i = 0; i < 17; i++) {
    const zombie = addMob("minecraft:zombie", { x: 100 + i, y: 64, z: 100 });
    triggerEntityDie(zombie, "entityAttack", state.players[0]);
  }
  assert.ok(progress() >= 100, "убийства дают очки");
  advance(20);
  assert.ok(hasMessage("Уровень мира повысился: 1 → 2"), "сообщение о повышении уровня");
  assert.equal(state.worldProps.get(C.LEVEL_PROPERTY), 2);
  assert.equal(countMessages("Уровень мира повысился"), 1, "одно сообщение, без спама");
});

await test("эволюция: убийство мобом игрока не даёт очков, убийство игроком даёт 3", () => {
  resetWorld();
  setLevel(0);
  const player = addPlayer("kill-player", { x: 0, y: 64, z: 0 });
  const first = addMob("minecraft:zombie", { x: 5, y: 64, z: 5 });
  triggerEntityDie(first, "entityAttack");
  assert.equal(progress(), 0, "без игрока-убийцы очков нет");
  const second = addMob("minecraft:skeleton", { x: 6, y: 64, z: 5 });
  triggerEntityDie(second, "entityAttack", player);
  assert.equal(progress(), C.POINTS_PER_KILL, "очки за убийство игроком");
});

await test("эволюция: set_level ставит уровень, status и help отвечают в чат", () => {
  resetWorld();
  state.messages.length = 0;
  triggerScriptEvent("evolving_mobs:set_level", "2");
  assert.equal(state.worldProps.get(C.LEVEL_PROPERTY), 2);
  assert.equal(progress(), C.LEVEL_THRESHOLDS[2]);
  assert.ok(hasMessage("Уровень мира поставлен: 2"));

  state.messages.length = 0;
  triggerScriptEvent("evolving_mobs:status");
  assert.ok(hasMessage("Уровень мира 2 из 4"));
  assert.ok(hasMessage("ранг мобов 2 из 3"));

  state.messages.length = 0;
  triggerScriptEvent("evolving_mobs:help");
  assert.ok(hasMessage("evolving_mobs:status"));
  assert.ok(hasMessage("evolving_mobs:set_level"));

  state.messages.length = 0;
  triggerScriptEvent("evolving_mobs:unknown");
  assert.equal(state.messages.length, 0, "неизвестная команда молчит");
});

// ============================================================================
//  Интеграция: предмет «Эволюция»
// ============================================================================

await test("предмет «Эволюция»: ПКМ пишет состояние в чат и обновляет описание", () => {
  resetWorld();
  setLevel(3);
  const player = addPlayer("item-player", { x: 0, y: 64, z: 0 });
  const stack = new ItemStack(C.ITEM_ID, 1);
  player.container.setItem(0, stack);

  triggerItemUse(player, stack);
  assert.ok(hasMessage("Уровень мира 3 из 4"));
  const lore = player.container.getItem(0).getLore();
  assert.equal(lore.length, 4);
  assert.ok(lore[0].includes("Уровень мира: §f3"));
  assert.ok(lore[1].includes(String(C.LEVEL_THRESHOLDS[3])));

  state.messages.length = 0;
  triggerItemUse(player, new ItemStack("minecraft:apple", 1));
  assert.equal(state.messages.length, 0, "другой предмет ничего не пишет");
});

await test("повышение уровня обновляет описание предмета «Эволюция» в инвентаре", () => {
  resetWorld();
  setLevel(0);
  const player = addPlayer("lore-player", { x: 0, y: 64, z: 0 });
  player.container.setItem(4, new ItemStack(C.ITEM_ID, 1));
  triggerScriptEvent("evolving_mobs:set_level", "4");
  const lore = player.container.getItem(4).getLore();
  assert.ok(lore[0].includes("§f4"), "описание показывает новый уровень");
  assert.ok(lore[1].includes("максимум"));
  state.messages.length = 0;
});

// ============================================================================
//  Интеграция: ночная армия
// ============================================================================

await test("ночная армия: только ночью на уровне 4, группа с одной стороны, идёт к игроку", () => {
  resetWorld();
  setLevel(3);
  state.timeOfDay = 15000;
  state.day = 12;
  addPlayer("army-low", { x: 0, y: 64, z: 0 });
  advance(20);
  assert.equal(state.spawned.length, 0, "на уровне 3 армии нет");

  resetWorld();
  setLevel(4);
  state.timeOfDay = 15000;
  state.day = 13;
  const player = addPlayer("army-player", { x: 0, y: 64, z: 0 });
  advance(20);

  const members = state.spawned.filter((entity) => C.ARMY_TYPES.includes(entity.typeId));
  assert.equal(members.length, C.ARMY_SIZE, "армия из 4 мобов");
  for (const mob of members) {
    assert.ok(mob.nameTag.includes("Армия ночи"), "имя армии");
    assert.ok(mob.effects.some((effect) => effect.typeId === "speed"), "армия ускорена");
    const dist = L.horizontalDistance(mob.location, player.location);
    assert.ok(dist > 10 && dist < 30, "мобы появляются вокруг игрока на расстоянии");
  }
  const base = Math.atan2(
    members[0].location.z - player.location.z,
    members[0].location.x - player.location.x
  );
  const deltas = members.map((mob) => {
    let delta =
      Math.atan2(mob.location.z - player.location.z, mob.location.x - player.location.x) - base;
    while (delta > Math.PI) delta -= Math.PI * 2;
    while (delta < -Math.PI) delta += Math.PI * 2;
    return delta;
  });
  const spread = Math.max(...deltas) - Math.min(...deltas);
  assert.ok(spread < 1.0, "мобы появляются одним направлением");

  const before = members[0].knockbacks.length;
  advance(C.ARMY_STEER_INTERVAL + 20);
  assert.ok(members[0].knockbacks.length > before, "армия движется к игроку");
  const dir = L.directionToward(members[0].location, player.location);
  const force = members[0].knockbacks[members[0].knockbacks.length - 1].horizontalForce;
  assert.ok(force.x * dir.x + force.z * dir.z > 0, "движение в сторону игрока");
  assert.ok(hasMessage("Ночная армия идёт за тобой"), "одно сообщение игроку");
});

await test("ночная армия: не появляется в тот же день второй раз", () => {
  resetWorld();
  setLevel(4);
  state.timeOfDay = 15000;
  state.day = 14;
  const player = addPlayer("army-once", { x: 0, y: 64, z: 0 });
  advance(20);
  const armyCount = () =>
    state.spawned.filter((entity) => C.ARMY_TYPES.includes(entity.typeId)).length;
  const firstCount = armyCount();
  assert.equal(firstCount, C.ARMY_SIZE);
  advance(4000);
  assert.equal(armyCount(), firstCount, "второй армии в эту ночь нет");
  assert.ok(player.messages.filter((text) => text.includes("Ночная армия")).length === 1);
});

function assertEqualsNumber(actual, expected) {
  assert.equal(actual, expected);
}

console.log("\nИтого: " + passed + " прошло, " + failed + " упало.");
if (failed > 0) process.exitCode = 1;
