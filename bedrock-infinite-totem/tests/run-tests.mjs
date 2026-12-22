// Тесты «Бесконечного тотема» на заглушке @minecraft/server 2.12.0.
// Запуск из папки bedrock-infinite-totem:
//   node --experimental-loader ./tests/loader.mjs ./tests/run-tests.mjs

import assert from "node:assert/strict";
import {
  state,
  advance,
  resetWorld,
  addPlayer,
  setMainhand,
  setOffhand,
  getOffhand,
  triggerHurt,
  triggerSpawn,
  ItemStack,
  hasMessage,
} from "./stubs/server.mjs";
import * as C from "../InfiniteTotem_BP/scripts/config.js";
import * as L from "../InfiniteTotem_BP/scripts/logic.js";
import "../InfiniteTotem_BP/scripts/main.js";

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

function totem(amount = 1) {
  return new ItemStack(C.TOTEM_ID, amount);
}

function assertTotemEffects(player) {
  assert.equal(player.health.currentValue, 1, "здоровье должно стать 1");
  const regen = player.effects.get("regeneration");
  const absorption = player.effects.get("absorption");
  const fire = player.effects.get("fire_resistance");
  assert.ok(regen, "нет регенерации");
  assert.equal(regen.amplifier, 1, "регенерация должна быть II");
  assert.equal(regen.duration, 900, "длительность регенерации 900 тиков");
  assert.ok(absorption, "нет поглощения");
  assert.equal(absorption.amplifier, 1, "поглощение должно быть II");
  assert.equal(absorption.duration, 100, "длительность поглощения 100 тиков");
  assert.ok(fire, "нет огнестойкости");
  assert.equal(fire.amplifier, 0, "огнестойкость должна быть I");
  assert.equal(fire.duration, 800, "длительность огнестойкости 800 тиков");
}

await test("логика: тотем, смертельный урон, пустота, поверхность", () => {
  assert.equal(L.isTotemStack({ typeId: "minecraft:totem_of_undying", amount: 1 }), true);
  assert.equal(L.isTotemStack({ typeId: "minecraft:totem_of_undying", amount: 0 }), false);
  assert.equal(L.isTotemStack({ typeId: "minecraft:apple", amount: 1 }), false);
  assert.equal(L.isTotemStack(undefined), false);
  assert.equal(L.isOutOfWorldCause("selfDestruct"), true);
  assert.equal(L.isOutOfWorldCause("void"), true);
  assert.equal(L.isOutOfWorldCause("fall"), false);
  assert.equal(L.isFatalDamage(20, 20, undefined), true);
  assert.equal(L.isFatalDamage(19, 20, undefined), false);
  assert.equal(L.isFatalDamage(24, 20, 0), true);
  assert.equal(L.isFatalDamage(23, 20, 0), false);

  resetWorld();
  const solid = { isAir: false, isLiquid: false, typeId: "minecraft:stone" };
  const water = { isAir: false, isLiquid: true, typeId: "minecraft:water" };
  const air = { isAir: true, isLiquid: false, typeId: "minecraft:air" };
  state.overworld.blockRule = (loc) => {
    if (loc.y <= 70) return solid;
    if (loc.y <= 73) return water;
    return air;
  };
  assert.equal(L.findSurfaceY(state.overworld, 10.7, -3.2), 71);
  assert.equal(L.isBelowWorld({ x: 0, y: -100, z: 0 }, state.overworld), true);
  assert.equal(L.isBelowWorld({ x: 0, y: 64, z: 0 }, state.overworld), false);
});

await test("обычный смертельный удар: тотем в основной руке возвращается, эффекты тотема", () => {
  resetWorld();
  const p = addPlayer("normal-main", { x: 0, y: 64, z: 0 });
  setMainhand(p, totem(1), 0);
  p.health.currentValue = 2;

  const result = triggerHurt(p, { damage: 5, cause: "entityAttack" });
  assert.equal(result.canceled, false, "обычный удар не отменяется");
  assert.equal(result.consumed, true, "ванильный тотем должен был сработать");

  const held = p.container.getItem(0);
  assert.ok(held, "тотем должен остаться в руке");
  assert.equal(held.typeId, C.TOTEM_ID);
  assert.equal(held.amount, 1);
  assertTotemEffects(p);
  assert.ok(p.actionBars.some((text) => text.includes("Тотем бессмертия спас")));
  assert.ok(!hasMessage("Ошибка"), "не должно быть ошибок");
});

await test("обычный смертельный удар: тотем во второй руке возвращается", () => {
  resetWorld();
  const p = addPlayer("normal-off", { x: 0, y: 64, z: 0 });
  setOffhand(p, totem(1));
  p.health.currentValue = 2;

  const result = triggerHurt(p, { damage: 8, cause: "entityAttack" });
  assert.equal(result.canceled, false);
  assert.equal(result.consumed, true);

  const off = getOffhand(p);
  assert.ok(off, "тотем должен остаться во второй руке");
  assert.equal(off.typeId, C.TOTEM_ID);
  assert.equal(off.amount, 1);
  assertTotemEffects(p);
});

await test("стак из 2 тотемов: возвращается всё количество", () => {
  resetWorld();
  const p = addPlayer("normal-stack", { x: 0, y: 64, z: 0 });
  setMainhand(p, totem(2), 3);
  p.selectedSlotIndex = 3;
  p.health.currentValue = 2;

  triggerHurt(p, { damage: 10, cause: "fall" });
  const held = p.container.getItem(3);
  assert.ok(held);
  assert.equal(held.amount, 2);
  assertTotemEffects(p);
});

await test("возврат в исходный слот, даже если игрок сменил слот до следующего тика", () => {
  resetWorld();
  const p = addPlayer("normal-slot", { x: 0, y: 64, z: 0 });
  setMainhand(p, totem(1), 0);
  p.container.setItem(1, new ItemStack("minecraft:apple", 1));
  p.selectedSlotIndex = 0;
  p.health.currentValue = 2;

  // afterEvents.entityHurt пропущен: проверяем отложенный возврат через system.run.
  triggerHurt(p, { damage: 5, cause: "entityAttack", skipAfterEvent: true });
  assert.equal(p.container.getItem(0), undefined, "ванильный тотем израсходован");
  p.selectedSlotIndex = 1;
  advance(1);

  const restored = p.container.getItem(0);
  assert.ok(restored && restored.typeId === C.TOTEM_ID && restored.amount === 1, "тотем возвращён в слот 0");
  assert.equal(p.container.getItem(1).typeId, "minecraft:apple", "слот 1 не тронут");
  assert.ok(p.effects.has("fire_resistance"));
});

await test("/kill: удар отменяется, тотем остаётся, эффекты выданы, игрок не телепортирован", () => {
  resetWorld();
  const p = addPlayer("kill-main", { x: 12.1, y: 64, z: -7.9 });
  setMainhand(p, totem(1), 0);
  p.health.currentValue = 20;

  const result = triggerHurt(p, { damage: 100000, cause: "selfDestruct" });
  assert.equal(result.canceled, true, "/kill должен быть отменён");
  assert.equal(result.consumed, false, "ванильный тотем не должен тратиться");
  assert.equal(p.teleports.length, 0, "на поверхности телепорт не нужен");

  advance(1);
  assertTotemEffects(p);
  const held = p.container.getItem(0);
  assert.ok(held && held.typeId === C.TOTEM_ID && held.amount === 1);
  assert.equal(p.location.x, 12.1);
  assert.equal(p.location.y, 64);
  assert.equal(p.location.z, -7.9);
});

await test("/kill во второй руке: тотем остаётся во второй руке", () => {
  resetWorld();
  const p = addPlayer("kill-off", { x: 0, y: 64, z: 0 });
  setOffhand(p, totem(1));

  const result = triggerHurt(p, { damage: 100000, cause: "selfDestruct" });
  assert.equal(result.canceled, true);
  advance(1);
  const off = getOffhand(p);
  assert.ok(off && off.typeId === C.TOTEM_ID && off.amount === 1);
  assertTotemEffects(p);
});

await test("/kill на y=-100: перенос на поверхность в те же X/Z, тотем остаётся", () => {
  resetWorld();
  const p = addPlayer("kill-void", { x: 10.7, y: -100, z: -3.2 });
  setMainhand(p, totem(1), 2);
  p.selectedSlotIndex = 2;
  p.health.currentValue = 20;

  const result = triggerHurt(p, { damage: 100000, cause: "selfDestruct" });
  assert.equal(result.canceled, true);
  advance(1);

  assert.equal(p.teleports.length, 1, "должен быть один телепорт");
  assert.deepEqual(p.teleports[0].location, { x: 10.5, y: 65, z: -3.5 });
  assert.equal(p.location.y, 65);
  assert.ok(p.velocityClears >= 1, "скорость сброшена");
  assertTotemEffects(p);
  const held = p.container.getItem(2);
  assert.ok(held && held.typeId === C.TOTEM_ID && held.amount === 1);
});

await test("пустота: не смертельный удар проходит, смертельный — отменяется и переносит наверх", () => {
  resetWorld();
  const p = addPlayer("void-fall", { x: 5.2, y: -100, z: 8.8 });
  setMainhand(p, totem(1), 0);
  p.health.currentValue = 20;

  const first = triggerHurt(p, { damage: 4, cause: "void" });
  assert.equal(first.canceled, false, "не смертельный удар пустоты не отменяется");
  assert.equal(p.health.currentValue, 16);
  assert.ok(p.container.getItem(0), "тотем на месте");
  assert.equal(p.teleports.length, 0);

  const second = triggerHurt(p, { damage: 20, cause: "void" });
  assert.equal(second.canceled, true, "смертельный удар пустоты отменяется");
  advance(1);

  assert.equal(p.location.y, 65);
  assert.equal(p.location.x, 5.5);
  assert.equal(p.location.z, 8.5);
  assertTotemEffects(p);
  const held = p.container.getItem(0);
  assert.ok(held && held.typeId === C.TOTEM_ID && held.amount === 1);
});

await test("пустота: поверхность ищется над водой и воздухом", () => {
  resetWorld();
  const solid = { isAir: false, isLiquid: false, typeId: "minecraft:stone" };
  const water = { isAir: false, isLiquid: true, typeId: "minecraft:water" };
  const air = { isAir: true, isLiquid: false, typeId: "minecraft:air" };
  state.overworld.blockRule = (loc) => {
    if (loc.y <= 70) return solid;
    if (loc.y <= 75) return water;
    return air;
  };
  const p = addPlayer("void-water", { x: 1.2, y: -70, z: 2.4 });
  setMainhand(p, totem(1), 0);

  triggerHurt(p, { damage: 100, cause: "void" });
  advance(1);
  assert.equal(p.location.y, 71, "игрок стоит на твёрдом блоке под водой");
});

await test("нет тотема: удары не отменяются, тотем не создаётся", () => {
  resetWorld();
  const p = addPlayer("no-totem", { x: 0, y: 64, z: 0 });
  p.health.currentValue = 2;

  const normal = triggerHurt(p, { damage: 5, cause: "entityAttack" });
  assert.equal(normal.canceled, false);
  assert.equal(p.health.currentValue, 0);
  assert.equal(p.effects.size, 0);

  resetWorld();
  const p2 = addPlayer("no-totem-kill", { x: 0, y: 64, z: 0 });
  const kill = triggerHurt(p2, { damage: 100000, cause: "selfDestruct" });
  assert.equal(kill.canceled, false, "/kill без тотема не отменяется");
  assert.equal(p2.messages.length, 0);
});

await test("не смертельный удар с тотемом: тотем не тратится и не возвращается заново", () => {
  resetWorld();
  const p = addPlayer("nonfatal", { x: 0, y: 64, z: 0 });
  setMainhand(p, totem(1), 0);
  p.health.currentValue = 20;

  const result = triggerHurt(p, { damage: 5, cause: "entityAttack" });
  assert.equal(result.canceled, false);
  assert.equal(result.consumed, false);
  assert.equal(p.health.currentValue, 15);
  const held = p.container.getItem(0);
  assert.ok(held && held.typeId === C.TOTEM_ID && held.amount === 1);
  assert.ok(!p.effects.has("fire_resistance"), "огнестойкость не должна выдаваться");
  advance(1);
});

await test("ошибка переноса из пустоты пишется в чат, но игрок всё равно спасён", () => {
  resetWorld();
  const p = addPlayer("error-void", { x: 0, y: -100, z: 0 });
  setMainhand(p, totem(1), 0);
  p.teleportError = new Error("teleport failed");

  const result = triggerHurt(p, { damage: 100000, cause: "void" });
  assert.equal(result.canceled, true);
  advance(1);

  assert.ok(hasMessage("Ошибка"), "в чат должна уйти ошибка");
  assert.ok(hasMessage("перенос из пустоты"), "должен быть указан этап ошибки");
  assert.ok(hasMessage("teleport failed"), "должна быть причина ошибки");
  assertTotemEffects(p);
  assert.ok(p.container.getItem(0), "тотем остался в руке");
});

await test("приветствие при входе сообщает версию и что аддон загружен", () => {
  resetWorld();
  const p = addPlayer("greet", { x: 0, y: 64, z: 0 });
  triggerSpawn(p, true);
  assert.ok(hasMessage("Бесконечный тотем"));
  assert.ok(hasMessage(C.ADDON_VERSION));
  assert.ok(hasMessage("загружен"));
});

console.log("\nИтого: " + passed + " прошло, " + failed + " упало.");
if (failed > 0) process.exitCode = 1;
