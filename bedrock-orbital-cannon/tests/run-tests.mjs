// Прогон логики «Орбитальной пушки» на заглушках @minecraft/server и
// @minecraft/server-ui. Запуск:
//   node --experimental-loader ./tests/loader.mjs ./tests/run-tests.mjs
// (из папки bedrock-orbital-cannon).

import assert from "node:assert/strict";
import {
  state,
  advance,
  settle,
  resetWorld,
  addPlayer,
  triggerSpawn,
  triggerLeave,
  triggerItemUse,
  triggerScriptEvent,
  ItemStack,
  hasMessage,
} from "./stubs/server.mjs";
import { ui, FormCancelationReason } from "./stubs/server-ui.mjs";
import * as C from "../OrbitalCannon_BP/scripts/config.js";
import * as L from "../OrbitalCannon_BP/scripts/logic.js";
import "../OrbitalCannon_BP/scripts/main.js";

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

async function flush(rounds = 8) {
  for (let i = 0; i < rounds; i++) await settle();
}

function groupSpawnTicks() {
  const counts = new Map();
  for (const entity of state.spawned) {
    counts.set(entity.tick, (counts.get(entity.tick) || 0) + 1);
  }
  return counts;
}

function assertVolleyBlock(value, bx, by, bz) {
  const location = value.location || value;
  assert.ok(location.x >= bx && location.x < bx + 1, "x вне блока: " + location.x);
  assert.ok(location.y >= by && location.y < by + 1, "y вне блока: " + location.y);
  assert.ok(location.z >= bz && location.z < bz + 1, "z вне блока: " + location.z);
}

// ============================================================================
//  Чистая логика
// ============================================================================

await test("логика: координаты, отрицательные числа, запятая, границы", () => {
  const ok = L.parseCoords("-5,5", "70.25", "-10");
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.coords, { x: -5.5, y: 70.25, z: -10 });
  assert.equal(L.parseCoords("", "64", "0").ok, false);
  assert.equal(L.parseCoords("abc", "64", "0").ok, false);
  assert.equal(L.parseCoords("0", "-65", "0").ok, false);
  assert.equal(L.parseCoords("0", "321", "0").ok, false);
  assert.equal(L.parseCoords("30000000", "64", "0").ok, false);
  assert.equal(L.parseCoords("0", "64", "NaN").ok, false);
  assert.equal(L.parseCoords("0", "-64", "0").ok, true);
  assert.equal(L.parseCoords("0", "320", "0").ok, true);
  assert.equal(L.formatCoords(-5.5, 70, -10.126), "X -5.5, Y 70, Z -10.13");
  assert.deepEqual(L.blockCenter({ x: -5.5, y: 70.25, z: -10 }).block, { x: -6, y: 70, z: -10 });
});

await test("логика: режимы и разбор команды fire", () => {
  assert.equal(L.normalizeMode("volley"), "volley");
  assert.equal(L.normalizeMode("Залп"), "volley");
  assert.equal(L.normalizeMode("сверхмощный"), "super");
  assert.equal(L.normalizeMode("ковёр"), "carpet");
  assert.equal(L.normalizeMode("ковер"), "carpet");
  assert.equal(L.normalizeMode("нет такого"), undefined);

  const ok = L.parseFireArgs(["carpet", "-100", "64", "-200"]);
  assert.equal(ok.ok, true);
  assert.equal(ok.mode, "carpet");
  assert.deepEqual(ok.coords, { x: -100, y: 64, z: -200 });
  assert.equal(L.parseFireArgs(["volley", "1", "2"]).ok, false);
  assert.equal(L.parseFireArgs(["nuke", "1", "2", "3"]).ok, false);
  assert.equal(L.parseFireArgs(["volley", "1", "999", "3"]).ok, false);
});

await test("логика: залп — все точки внутри одного блока", () => {
  const { block, center } = L.blockCenter({ x: -10.3, y: 70.8, z: -5.2 });
  assert.deepEqual(block, { x: -11, y: 70, z: -6 });
  for (let i = 0; i < 5000; i++) {
    const loc = L.volleyLocation(center);
    assertVolleyBlock(loc, block.x, block.y, block.z);
  }
});

await test("логика: ковёр — круг радиуса 32 и равномерность по площади", () => {
  const { center } = L.blockCenter({ x: 0, y: 64, z: 0 });
  let inner = 0;
  const quadrants = [0, 0, 0, 0];
  for (let i = 0; i < 2000; i++) {
    const loc = L.carpetLocation(center, C.CARPET_RADIUS, C.CARPET_DROP_HEIGHT);
    const dx = loc.x - center.x;
    const dz = loc.z - center.z;
    const dist = Math.hypot(dx, dz);
    assert.ok(dist <= C.CARPET_RADIUS + 1e-9, "вне круга: " + dist);
    assert.ok(loc.y >= center.y + C.CARPET_DROP_HEIGHT - 1e-9);
    assert.ok(loc.y <= C.MAX_SPAWN_Y + 1e-9);
    if (dist <= C.CARPET_RADIUS / 2) inner++;
    quadrants[(dx >= 0 ? 0 : 2) + (dz >= 0 ? 0 : 1)]++;
  }
  // Половина радиуса = четверть площади: ожидаем ~500 из 2000.
  assert.ok(inner > 440 && inner < 560, "внутренняя четверть: " + inner);
  for (const count of quadrants) assert.ok(count > 440, "квадрант: " + count);
  assert.equal(L.superTotalEquivalent(), 10368);
  assert.equal(L.explosionTntEquivalent(C.SUPER_EXPLOSION_RADIUS, 4), 216);
});

await test("логика: перезарядка", () => {
  assert.equal(L.cooldownTicksLeft(100, 700), 600);
  assert.equal(L.cooldownSecondsLeft(100, 700), 30);
  assert.equal(L.cooldownTicksLeft(701, 700), 0);
  assert.equal(L.cooldownSecondsLeft(700, 700), 0);
});

// ============================================================================
//  Вход, пульт, запасные часы, полный инвентарь
// ============================================================================

await test("вход: приветствие, пульт один раз, без дублей", async () => {
  resetWorld();
  const p = addPlayer("welcome-1", { x: 12.7, y: 64.4, z: -3.2 });
  triggerSpawn(p, true);
  advance(20);
  await flush();

  assert.equal(p.container.countType(C.ITEM_ID), 1);
  assert.equal(p.container.getItem(0).getDynamicProperty(C.ITEM_MARK), true);
  assert.ok(hasMessage("загружен и работает"));
  assert.ok(hasMessage("Пульт выдан в инвентарь"));
  assert.ok(hasMessage("/scriptevent oc help"));
  assert.ok(p.titles.some((title) => title.text.includes("Орбитальная пушка")));
  assert.ok(p.sounds.some((sound) => sound.id === "note.pling"));

  // Повторный вход в той же сессии не создаёт второй пульт.
  triggerSpawn(p, true);
  advance(20);
  await flush();
  assert.equal(p.container.countType(C.ITEM_ID), 1);

  // Выход и новый вход с пультом в инвентаре: снова не дублируем.
  const remoteStack = p.container.getItem(0);
  triggerLeave(p);
  const p2 = addPlayer("welcome-1", { x: 6, y: 64, z: 6 });
  p2.container.addItem(remoteStack);
  triggerSpawn(p2, true);
  advance(20);
  await flush();
  assert.equal(p2.container.countType(C.ITEM_ID), 1);
  assert.ok(hasMessage("уже у тебя в инвентаре"));
});

await test("пульт: запасные ванильные часы, если кастомный предмет не загрузился", async () => {
  resetWorld();
  state.customItemAvailable = false;
  const p = addPlayer("fallback-1", { x: 0, y: 64, z: 0 });
  triggerSpawn(p, true);
  advance(20);
  await flush();

  assert.equal(p.container.countType(C.FALLBACK_ITEM_ID), 1);
  const clock = p.container.getItem(0);
  assert.equal(clock.getDynamicProperty(C.ITEM_MARK), true);
  assert.ok(clock.nameTag.includes("Пульт орбитальной пушки"));

  ui.queue.push({ canceled: false, selection: 1 }); // «Отмена»
  triggerItemUse(p, clock, false);
  advance(1);
  await flush();
  assert.equal(ui.forms.length, 1);
  assert.ok(ui.forms[0].buttons[0].text.includes("Огонь"));
  assert.ok(ui.forms[0].buttons[1].text.includes("Отмена"));
  assert.equal(state.spawned.length, 0);
});

await test("пульт: полный инвентарь, затем выдача командой", async () => {
  resetWorld();
  const p = addPlayer("full-1", { x: 0, y: 64, z: 0 });
  for (let i = 0; i < p.container.size; i++) p.container.setItem(i, new ItemStack("minecraft:dirt", 64));
  triggerSpawn(p, true);
  advance(20);
  await flush();

  assert.equal(p.container.countType(C.ITEM_ID), 0);
  assert.ok(hasMessage("нет места для пульта"));

  p.container.setItem(0, undefined);
  triggerScriptEvent("give", p, "oc");
  assert.equal(p.container.countType(C.ITEM_ID), 1);
  assert.ok(hasMessage("Пульт выдан в инвентарь"));
  triggerScriptEvent("give", p, "oc");
  assert.equal(p.container.countType(C.ITEM_ID), 1);
  assert.ok(hasMessage("уже у тебя в инвентаре"));
});

// ============================================================================
//  Команды
// ============================================================================

await test("команды: help, status, give, ошибки fire", () => {
  resetWorld();
  const p = addPlayer("cmd-1", { x: 1, y: 64, z: 2 });

  triggerScriptEvent("help", p, "oc");
  assert.ok(hasMessage("/scriptevent oc help"));
  assert.ok(hasMessage("/scriptevent oc fire <режим> <x> <y> <z>"));

  triggerScriptEvent("status", p, "oc");
  assert.ok(hasMessage("Пушка готова к выстрелу"));
  assert.ok(hasMessage("Твои координаты"));

  triggerScriptEvent("give", p, "oc");
  assert.equal(p.container.countType(C.ITEM_ID), 1);

  triggerScriptEvent("fire nope 1 2 3", p, "oc");
  assert.ok(hasMessage("Неизвестный режим"));

  triggerScriptEvent("fire volley 1 2", p, "oc");
  assert.ok(hasMessage("Формат: /scriptevent oc fire"));

  triggerScriptEvent("fire volley 1 999 3", p, "oc");
  assert.ok(hasMessage("Y должен быть от -64 до 320"));

  triggerScriptEvent("unknown", p, "oc");
  assert.ok(hasMessage("Неизвестная команда"));
  assert.equal(state.spawned.length, 0);
});

// ============================================================================
//  Меню, залп, перезарядка, отмена
// ============================================================================

await test("меню: пульт → «Огонь» → координаты → залп 1000 за 5 тиков", async () => {
  resetWorld();
  const p = addPlayer("menu-1", { x: 12.7, y: 64.4, z: -3.2 });
  triggerSpawn(p, true);
  advance(20);
  await flush();
  const remote = p.container.getItem(0);
  assert.ok(remote && remote.typeId === C.ITEM_ID);

  ui.queue.push({ canceled: false, selection: 0 }); // «Огонь»
  ui.queue.push({ canceled: false, formValues: ["25", "80", "-10", 0] }); // X, Y, Z, «Залп»

  // На телефоне приходят оба события: itemUse и itemUseOn. Меню должно открыться один раз.
  triggerItemUse(p, remote, false);
  triggerItemUse(p, remote, true);
  advance(1);
  await flush();

  assert.equal(ui.forms.length, 2, "должны быть ActionForm и ModalForm, без дубля");
  const action = ui.forms[0];
  const modal = ui.forms[1];
  assert.equal(action.kind, "action");
  assert.ok(action.buttons[0].text.includes("Огонь"));
  assert.ok(action.buttons[1].text.includes("Отмена"));
  assert.equal(modal.kind, "modal");
  assert.equal(modal.controls.filter((control) => control.kind === "textField").length, 3);
  const dropdown = modal.controls.find((control) => control.kind === "dropdown");
  assert.equal(dropdown.options.length, 3);
  assert.ok(dropdown.options[0].includes("Залп"));
  assert.ok(dropdown.options[1].includes("Сверхмощный"));
  assert.ok(dropdown.options[2].includes("Ковёр"));
  assert.equal(modal.submitText, "Огонь");
  assert.equal(state.spawned.length, 0, "до подгрузки чанка спавна нет");

  advance(10); // подготовка чанка и старт
  assert.equal(state.spawned.length, 0);
  assert.ok(p.titles.some((title) => title.text.includes("ОРБИТАЛЬНЫЙ УДАР")));
  assert.ok(p.sounds.some((sound) => sound.id === C.SHOT_SOUND && sound.options.volume >= 3));
  assert.ok(hasMessage("Режим «Залп»"));
  assert.ok(hasMessage("X 25, Y 80, Z -10"));

  advance(1);
  assert.equal(state.spawned.length, 200, "первый тик — 200 ТНТ");
  advance(4);
  assert.equal(state.spawned.length, 1000);

  const byTick = groupSpawnTicks();
  assert.equal(byTick.size, 5, "5 тиков спавна");
  assert.equal(Math.max(...byTick.values()), 200, "не больше 200 за тик");
  assert.equal(Math.min(...byTick.values()), 200);
  for (const entity of state.spawned) {
    assert.equal(entity.typeId, "minecraft:tnt");
    assertVolleyBlock(entity, 25, 80, -10);
  }
  assert.ok(hasMessage("готово, ТНТ 1000 из 1000"));
  assert.equal(state.tickingChunks.size, 25, "чанки удерживаются, пока горят ТНТ");

  // Перезарядка: команда сразу после залпа не стреляет.
  triggerScriptEvent("fire volley 0 64 0", p, "oc");
  assert.ok(hasMessage("Пушка на перезарядке"));
  assert.equal(state.spawned.length, 1000);

  // Ждём снятия tickingarea, но не всю перезарядку.
  advance(200);
  assert.equal(state.tickingChunks.size, 0, "tickingarea снята после выстрела");

  // Меню во время перезарядки: «Огонь» не открывает ввод координат.
  const formsBefore = ui.forms.length;
  ui.queue.push({ canceled: false, selection: 0 });
  triggerItemUse(p, remote, false);
  advance(1);
  await flush();
  assert.equal(ui.forms.length, formsBefore + 1, "только ActionForm, без ModalForm");
  assert.ok(hasMessage("Пушка на перезарядке"));
  assert.equal(state.spawned.length, 1000);

  // Перезарядка прошла: «Отмена» закрывает меню и ничего не стреляет.
  advance(400);
  const formsBeforeCancel = ui.forms.length;
  ui.queue.push({ canceled: false, selection: 1 });
  triggerItemUse(p, remote, false);
  advance(1);
  await flush();
  assert.equal(ui.forms.length, formsBeforeCancel + 1);
  assert.equal(state.spawned.length, 1000);
  assert.ok(!hasMessage("неверные координаты"));
});

await test("меню: неверные координаты отклоняются, дробные и режим «Сверхмощный» работают", async () => {
  resetWorld();
  const p = addPlayer("modal-1", { x: 0, y: 64, z: 0 });
  triggerSpawn(p, true);
  advance(20);
  await flush();
  const remote = p.container.getItem(0);

  ui.queue.push({ canceled: false, selection: 0 });
  ui.queue.push({ canceled: false, formValues: ["abc", "64", "0", 0] });
  triggerItemUse(p, remote, false);
  advance(1);
  await flush();
  assert.ok(hasMessage("Неверные координаты"));
  assert.equal(state.spawned.length, 0);
  assert.equal(state.explosions.length, 0);

  advance(10);
  ui.queue.push({ canceled: false, selection: 0 });
  ui.queue.push({ canceled: false, formValues: ["-5,5", "70", "10.25", 1] });
  triggerItemUse(p, remote, false);
  advance(1);
  await flush();
  assert.equal(ui.forms.length, 4);

  advance(10 + C.SUPER_START_DELAY_TICKS + C.SUPER_EXPLOSIONS - 1);
  assert.equal(state.spawned.length, 1, "один ТНТ");
  assert.deepEqual(state.spawned[0].location, { x: -5.5, y: 70.5, z: 10.5 });
  assert.equal(state.explosions.length, C.SUPER_EXPLOSIONS);
  const superCenter = { x: -5.5, y: 70.5, z: 10.5 };
  for (const explosion of state.explosions) {
    assert.equal(explosion.radius, C.SUPER_EXPLOSION_RADIUS);
    const dist = Math.hypot(explosion.location.x - superCenter.x, explosion.location.z - superCenter.z);
    assert.ok(dist <= C.SUPER_CRATER_RADIUS + 1e-9, "взрыв вне кратера: " + dist);
  }
  assert.ok(hasMessage("Режим «Сверхмощный»"));
  assert.ok(hasMessage("X -5.5, Y 70, Z 10.25"));
  advance(700);
});

// ============================================================================
//  «Залп» командой
// ============================================================================

await test("команда fire залп: отрицательные координаты, 200 за тик, кулдаун", () => {
  resetWorld();
  const p = addPlayer("volley-1", { x: 0, y: 64, z: 0 });

  triggerScriptEvent("fire залп -120 64 -240", p, "oc");
  assert.equal(state.spawned.length, 0);
  advance(10);
  advance(1);
  assert.equal(state.spawned.length, 200);
  advance(4);
  assert.equal(state.spawned.length, 1000);

  const byTick = groupSpawnTicks();
  assert.equal(byTick.size, 5);
  for (const count of byTick.values()) assert.ok(count <= 200);
  for (const entity of state.spawned) assertVolleyBlock(entity, -120, 64, -240);

  triggerScriptEvent("fire volley 1 64 1", p, "oc");
  assert.ok(hasMessage("Пушка на перезарядке. Осталось"));
  assert.equal(state.spawned.length, 1000);

  advance(700);
  triggerScriptEvent("fire volley 1 64 1", p, "oc");
  advance(10);
  advance(1);
  assert.equal(state.spawned.length, 1200, "после перезарядки пушка снова стреляет");
  advance(700);
});

// ============================================================================
//  «Сверхмощный»
// ============================================================================

await test("команда fire super: 1 ТНТ и цепочка взрывов по площади", () => {
  resetWorld();
  const p = addPlayer("super-1", { x: 0, y: 64, z: 0 });

  triggerScriptEvent("fire super 50 70 -30", p, "oc");
  advance(10);
  assert.equal(state.spawned.length, 1);
  assert.equal(state.spawned[0].typeId, "minecraft:tnt");
  assert.deepEqual(state.spawned[0].location, { x: 50.5, y: 70.5, z: -29.5 });
  assert.equal(state.explosions.length, 0, "взрывы начинаются через несколько тиков");

  advance(C.SUPER_START_DELAY_TICKS);
  assert.equal(state.explosions.length, 1);
  advance(C.SUPER_EXPLOSIONS - 1);
  assert.equal(state.explosions.length, C.SUPER_EXPLOSIONS);
  assert.equal(state.spawned.length, 1, "больше одного ТНТ нет");

  const explosionTicks = new Set();
  const superCenter = { x: 50.5, y: 70.5, z: -29.5 };
  for (const explosion of state.explosions) {
    const dist = Math.hypot(explosion.location.x - superCenter.x, explosion.location.z - superCenter.z);
    assert.ok(dist <= C.SUPER_CRATER_RADIUS + 1e-9, "взрыв вне кратера: " + dist);
    assert.equal(explosion.radius, C.SUPER_EXPLOSION_RADIUS);
    assert.equal(explosion.options.breaksBlocks, true);
    assert.equal(explosion.options.causesFire, false);
    explosionTicks.add(explosion.tick);
  }
  assert.equal(explosionTicks.size, C.SUPER_EXPLOSIONS, "по одному взрыву за тик");
  assert.ok(hasMessage("Режим «Сверхмощный»"));
  assert.ok(hasMessage("около 10368 обычных ТНТ"));
  assert.ok(hasMessage("X 50, Y 70, Z -30"));

  triggerScriptEvent("fire super 1 64 1", p, "oc");
  assert.ok(hasMessage("Пушка на перезарядке"));
  assert.equal(state.spawned.length, 1);
  advance(700);
});

// ============================================================================
//  «Ковёр»
// ============================================================================

await test("команда fire carpet: 2000 ТНТ по кругу радиуса 32, порциями", () => {
  resetWorld();
  const p = addPlayer("carpet-1", { x: 0, y: 64, z: 0 });

  triggerScriptEvent("fire carpet -200 64 300", p, "oc");
  advance(10);
  advance(1);
  assert.equal(state.spawned.length, 200);
  advance(9);
  assert.equal(state.spawned.length, 2000);

  const center = { x: -199.5, y: 64.5, z: 300.5 };
  let inner = 0;
  const chunks = new Set();
  for (const entity of state.spawned) {
    assert.equal(entity.typeId, "minecraft:tnt");
    const distance = Math.hypot(entity.location.x - center.x, entity.location.z - center.z);
    assert.ok(distance <= C.CARPET_RADIUS + 1e-9, "ТНТ вне круга: " + distance);
    assert.ok(entity.location.y >= center.y + C.CARPET_DROP_HEIGHT - 1e-9);
    assert.ok(entity.location.y <= C.MAX_SPAWN_Y + 1e-9);
    if (distance <= C.CARPET_RADIUS / 2) inner++;
    chunks.add(L.chunkKeyFor(entity.location.x, entity.location.z));
  }
  assert.ok(inner > 440 && inner < 560, "распределение по площади, inner=" + inner);
  assert.ok(chunks.size > 10, "ТНТ разбросаны по разным чанкам: " + chunks.size);

  const byTick = groupSpawnTicks();
  assert.equal(byTick.size, 10);
  for (const count of byTick.values()) assert.ok(count <= 200);
  assert.ok(hasMessage("Режим «Ковёр»"));
  assert.ok(hasMessage("X -200, Y 64, Z 300"));
  advance(700);
});

// ============================================================================
//  Чанки: загрузка, отказ, выгрузка посреди выстрела
// ============================================================================

await test("дальние координаты: tickingarea загружает чанк, сообщение в чат, спавн только после загрузки", () => {
  resetWorld();
  const p = addPlayer("far-1", { x: 0, y: 64, z: 0 });
  state.chunkRule = (key) => state.loadedChunks.has(key);

  triggerScriptEvent("fire volley 10000 64 10000", p, "oc");
  assert.ok(hasMessage("Цель далеко: загружаю чанк"));
  assert.ok(hasMessage("X 10000, Y 64, Z 10000"));
  assert.equal(state.spawned.length, 0);
  assert.equal(state.tickingCommands.length, 1);
  assert.equal(state.tickingCommands[0], "tickingarea add circle 10000 64 10000 2 oc_shot");

  advance(9);
  assert.equal(state.spawned.length, 0, "до окончания загрузки не стреляем");
  advance(1);
  advance(5);
  assert.equal(state.spawned.length, 1000);
  for (const entity of state.spawned) assertVolleyBlock(entity, 10000, 64, 10000);

  advance(180);
  assert.equal(state.tickingChunks.size, 0, "временный чанк снят после выстрела");
  advance(700);
});

await test("дальние координаты без tickingarea: выстрел отменяется, спавна нет", () => {
  resetWorld();
  const p = addPlayer("far-blocked-1", { x: 0, y: 64, z: 0 });
  state.chunkRule = (key) => state.loadedChunks.has(key);
  state.allowTickingArea = false;

  triggerScriptEvent("fire volley 10000 64 10000", p, "oc");
  assert.ok(hasMessage("не загружен, и загрузить его не удалось"));
  assert.ok(hasMessage("Выстрел отменён"));
  assert.equal(state.spawned.length, 0);
  assert.equal(state.tickingCommands.length, 0);

  advance(30);
  assert.equal(state.spawned.length, 0);
});

await test("чанк выгрузился посреди залпа: спавн прекращается, в чат идёт сообщение", () => {
  resetWorld();
  const p = addPlayer("far-drop-1", { x: 0, y: 64, z: 0 });
  state.chunkRule = (key) => state.loadedChunks.has(key);
  state.unloadAfterSpawns = 400;

  triggerScriptEvent("fire volley 20000 64 20000", p, "oc");
  advance(10);
  advance(1);
  assert.equal(state.spawned.length, 200);
  advance(1);
  assert.equal(state.spawned.length, 400, "на 400-м ТНТ чанк выгрузился");

  advance(1);
  assert.equal(state.spawned.length, 400, "новых ТНТ вне загруженного чанка нет");
  assert.ok(hasMessage("Выстрел прерван: чанк выгрузился"));
  assert.ok(hasMessage("Успело появиться: 400 ТНТ"));
  advance(700);
});

console.log("\nИтого: " + passed + " прошло, " + failed + " упало.");
if (failed > 0) process.exitCode = 1;
