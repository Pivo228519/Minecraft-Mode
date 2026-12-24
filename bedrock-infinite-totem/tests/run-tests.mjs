// Тесты «Бесконечного тотема» 1.6.0 на заглушке @minecraft/server 2.12.0.
// Запуск из папки bedrock-infinite-totem:
//   node --experimental-loader ./tests/loader.mjs ./tests/run-tests.mjs

import assert from "node:assert/strict";
import {
  state,
  advance,
  resetWorld,
  addPlayer,
  addMob,
  setMainhand,
  setOffhand,
  getOffhand,
  triggerHurt,
  triggerSpawn,
  triggerJoin,
  ItemStack,
  hasMessage,
  countMessages,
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

function vanilla(amount = 1) {
  return new ItemStack(C.VANILLA_TOTEM_ID, amount);
}

function custom(amount = 1) {
  return new ItemStack(C.CUSTOM_TOTEM_ID, amount);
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

await test("логика: только Бесконечный тотем бесконечный, смертельный урон, пустота, поверхность", () => {
  assert.equal(L.isInfiniteTotemStack({ typeId: "infinite_totem:infinite_totem", amount: 1 }), true);
  assert.equal(L.isInfiniteTotemStack({ typeId: "infinite_totem:infinite_totem", amount: 2 }), true);
  assert.equal(L.isInfiniteTotemStack({ typeId: "infinite_totem:infinite_totem", amount: 0 }), false);
  assert.equal(L.isInfiniteTotemStack({ typeId: "minecraft:totem_of_undying", amount: 1 }), false);
  assert.equal(L.isInfiniteTotemStack({ typeId: "minecraft:apple", amount: 1 }), false);
  assert.equal(L.isInfiniteTotemStack(undefined), false);
  assert.equal(L.isVanillaTotemType("minecraft:totem_of_undying"), true);
  assert.equal(L.isVanillaTotemType("infinite_totem:infinite_totem"), false);
  assert.equal(L.isCustomTotemType("infinite_totem:infinite_totem"), true);
  assert.equal(L.isOutOfWorldCause("selfDestruct"), true);
  assert.equal(L.isOutOfWorldCause("void"), true);
  assert.equal(L.isOutOfWorldCause("fall"), false);
  assert.equal(L.isFatalDamage(20, 20), true);
  assert.equal(L.isFatalDamage(19, 20), false);
  // Поглощение не учитывается: удар 2 при здоровье 1 считается смертельным.
  assert.equal(L.isFatalDamage(2, 1), true);
  assert.equal(L.isFatalDamage(1, 1), true);
  assert.equal(L.isFatalDamage(undefined, 20), true);
  assert.equal(L.isFatalDamage(5, undefined), true);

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

await test("Бесконечный тотем в основной руке: смертельный удар отменён, предмет остался, эффекты, в чат ничего не пишется", () => {
  resetWorld();
  const p = addPlayer("custom-main", { x: 0, y: 64, z: 0 });
  setMainhand(p, custom(1), 0);
  p.health.currentValue = 2;

  const result = triggerHurt(p, { damage: 5, cause: "entityAttack" });
  assert.equal(result.canceled, true, "смертельный удар должен быть отменён скриптом");
  assert.equal(result.consumed, false, "Бесконечный тотем не должен тратиться");
  advance(1);

  assertTotemEffects(p);
  const held = p.container.getItem(0);
  assert.ok(held && held.typeId === C.CUSTOM_TOTEM_ID && held.amount === 1, "Бесконечный тотем остался в руке");
  assert.equal(p.actionBars.length, 0, "над хотбаром ничего не показывается");
  assert.equal(state.messages.length, 0, "в чат ничего не пишется");
  assert.equal(p.messages.length, 0, "игроку в чат ничего не пишется");
  assert.ok(!hasMessage("Ошибка"), "не должно быть ошибок");
});

await test("Бесконечный тотем во второй руке: смертельный удар отменён, предмет остался", () => {
  resetWorld();
  const p = addPlayer("custom-off", { x: 0, y: 64, z: 0 });
  setOffhand(p, custom(1));
  p.health.currentValue = 2;

  const result = triggerHurt(p, { damage: 8, cause: "entityAttack" });
  assert.equal(result.canceled, true);
  advance(1);

  const off = getOffhand(p);
  assert.ok(off && off.typeId === C.CUSTOM_TOTEM_ID && off.amount === 1, "тотем остался во второй руке");
  assertTotemEffects(p);
  assert.equal(state.messages.length, 0, "в чат ничего не пишется");
});

await test("Бесконечный тотем в стаке (2 шт., слот 3): количество сохраняется, соседний слот не тронут", () => {
  resetWorld();
  const p = addPlayer("custom-stack", { x: 0, y: 64, z: 0 });
  setMainhand(p, custom(2), 3);
  p.container.setItem(1, new ItemStack("minecraft:apple", 1));
  p.health.currentValue = 2;

  const result = triggerHurt(p, { damage: 10, cause: "fall" });
  assert.equal(result.canceled, true);
  assert.equal(result.consumed, false);
  advance(1);

  const held = p.container.getItem(3);
  assert.ok(held && held.typeId === C.CUSTOM_TOTEM_ID && held.amount === 2, "оба тотема на месте");
  assert.equal(p.container.getItem(1).typeId, "minecraft:apple", "соседний слот не тронут");
  assertTotemEffects(p);
});

await test("ванильный тотем в основной руке расходуется как в ваниле и не возвращается", () => {
  resetWorld();
  const p = addPlayer("vanilla-main", { x: 0, y: 64, z: 0 });
  setMainhand(p, vanilla(1), 0);
  p.health.currentValue = 2;

  const result = triggerHurt(p, { damage: 10, cause: "fall" });
  assert.equal(result.canceled, false, "скрипт не должен отменять удар с ванильным тотемом");
  assert.equal(result.consumed, true, "ванильный тотем должен израсходоваться");
  advance(5);

  assert.equal(p.container.getItem(0), undefined, "ванильный тотем не возвращается в руку");
  assert.ok(!p.effects.has("fire_resistance"), "скрипт не добавляет эффекты при ванильном срабатывании");
  assert.equal(state.messages.length, 0, "в чат ничего не пишется");
  assert.ok(!hasMessage("Ошибка"), "не должно быть ошибок");
});

await test("ванильный тотем во второй руке расходуется и не возвращается", () => {
  resetWorld();
  const p = addPlayer("vanilla-off", { x: 0, y: 64, z: 0 });
  setOffhand(p, vanilla(1));
  p.health.currentValue = 2;

  const result = triggerHurt(p, { damage: 8, cause: "entityAttack" });
  assert.equal(result.canceled, false);
  assert.equal(result.consumed, true);
  advance(5);

  assert.equal(getOffhand(p), undefined, "тотем исчез из второй руки и не вернулся");
  assert.equal(state.messages.length, 0);
});

await test("стак из 2 ванильных тотемов: тратится один, остаётся один, стак не пополняется", () => {
  resetWorld();
  const p = addPlayer("vanilla-stack", { x: 0, y: 64, z: 0 });
  setMainhand(p, vanilla(2), 3);
  p.container.setItem(1, new ItemStack("minecraft:apple", 1));
  p.health.currentValue = 2;

  const result = triggerHurt(p, { damage: 10, cause: "fall" });
  assert.equal(result.canceled, false);
  assert.equal(result.consumed, true);
  advance(5);

  const held = p.container.getItem(3);
  assert.ok(held && held.typeId === C.VANILLA_TOTEM_ID && held.amount === 1, "в стеке остался один тотем");
  assert.equal(p.container.getItem(1).typeId, "minecraft:apple", "соседний слот не тронут");
  assert.equal(state.messages.length, 0);
});

await test("ванильный тотем не спасает от /kill в пустоте: скрипт не вмешивается и не возвращает тотем", () => {
  resetWorld();
  const p = addPlayer("vanilla-kill", { x: 10.7, y: -100, z: -3.2 });
  setMainhand(p, vanilla(1), 2);
  p.selectedSlotIndex = 2;
  p.health.currentValue = 20;

  const result = triggerHurt(p, { damage: 100000, cause: "selfDestruct" });
  assert.equal(result.canceled, false, "/kill с ванильным тотемом не отменяется");
  advance(5);

  assert.equal(p.teleports.length, 0, "скрипт не переносит игрока");
  assert.equal(p.health.currentValue, 0);
  const held = p.container.getItem(2);
  assert.ok(held && held.typeId === C.VANILLA_TOTEM_ID && held.amount === 1, "тотем остался в руке и не был тронут");
  assert.equal(state.messages.length, 0, "в чат ничего не пишется");
});

await test("/kill с Бесконечным тотемом: удар отменён, эффекты, без телепорта на поверхности", () => {
  resetWorld();
  const p = addPlayer("kill-custom", { x: 12.1, y: 64, z: -7.9 });
  setOffhand(p, custom(1));
  p.health.currentValue = 20;

  const result = triggerHurt(p, { damage: 100000, cause: "selfDestruct" });
  assert.equal(result.canceled, true, "/kill должен быть отменён");
  assert.equal(result.consumed, false);
  assert.equal(p.teleports.length, 0, "на поверхности телепорт не нужен");
  advance(1);

  assertTotemEffects(p);
  const off = getOffhand(p);
  assert.ok(off && off.typeId === C.CUSTOM_TOTEM_ID && off.amount === 1, "Бесконечный тотем остался во второй руке");
  assert.equal(p.location.x, 12.1);
  assert.equal(p.location.y, 64);
  assert.equal(p.location.z, -7.9);
  assert.equal(state.messages.length, 0, "в чат ничего не пишется");
});

await test("/kill в пустоте с Бесконечным тотемом в основной руке: перенос на поверхность в те же X/Z, оба тотема целы", () => {
  resetWorld();
  const p = addPlayer("kill-void", { x: 10.7, y: -100, z: -3.2 });
  setMainhand(p, custom(1), 2);
  p.selectedSlotIndex = 2;
  setOffhand(p, vanilla(1));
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
  assert.ok(held && held.typeId === C.CUSTOM_TOTEM_ID && held.amount === 1);
  const off = getOffhand(p);
  assert.ok(off && off.typeId === C.VANILLA_TOTEM_ID && off.amount === 1, "ванильный тотем во второй руке не тронут");
  assert.equal(state.messages.length, 0, "в чат ничего не пишется");
});

await test("пустота: не смертельный удар проходит, смертельный с Бесконечным тотемом — отменяется и переносит наверх", () => {
  resetWorld();
  const p = addPlayer("void-custom", { x: 5.2, y: -100, z: 8.8 });
  setMainhand(p, custom(1), 0);
  p.health.currentValue = 20;

  const first = triggerHurt(p, { damage: 4, cause: "void" });
  assert.equal(first.canceled, false, "не смертельный удар пустоты не отменяется");
  assert.equal(p.health.currentValue, 16);
  assert.ok(p.container.getItem(0), "тотем на месте");
  advance(1);
  assert.equal(state.messages.length, 0, "в чат ничего не пишется");
  assert.equal(p.teleports.length, 0);

  const second = triggerHurt(p, { damage: 20, cause: "void" });
  assert.equal(second.canceled, true, "смертельный удар пустоты отменяется");
  advance(1);

  assert.equal(p.location.y, 65);
  assert.equal(p.location.x, 5.5);
  assert.equal(p.location.z, 8.5);
  assertTotemEffects(p);
  const held = p.container.getItem(0);
  assert.ok(held && held.typeId === C.CUSTOM_TOTEM_ID && held.amount === 1);
  assert.equal(state.messages.length, 0, "в чат ничего не пишется");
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
  setMainhand(p, custom(1), 0);

  triggerHurt(p, { damage: 100, cause: "void" });
  advance(1);
  assert.equal(p.location.y, 71, "игрок стоит на твёрдом блоке под водой");
});

await test("несмертельный удар с Бесконечным тотемом: не отменяется, тотем не тратится, эффектов нет", () => {
  resetWorld();
  const p = addPlayer("nonfatal", { x: 0, y: 64, z: 0 });
  setMainhand(p, custom(1), 0);
  p.health.currentValue = 20;

  const result = triggerHurt(p, { damage: 5, cause: "entityAttack" });
  assert.equal(result.canceled, false);
  assert.equal(result.consumed, false);
  assert.equal(p.health.currentValue, 15);
  assert.ok(!p.effects.has("fire_resistance"), "огнестойкость не должна выдаваться");
  advance(1);
  const held = p.container.getItem(0);
  assert.ok(held && held.typeId === C.CUSTOM_TOTEM_ID && held.amount === 1);
  assert.equal(state.messages.length, 0, "в чат ничего не пишется");
});

await test("нет тотема: удары не отменяются, тотем не создаётся, сообщений нет", () => {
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
  advance(1);
  assert.equal(p2.messages.length, 0);
  assert.equal(state.messages.length, 0, "в чат ничего не пишется");
});

await test("ванильный тотем без beforeEvent и без события лечения: тратится и не возвращается", () => {
  resetWorld();
  const p = addPlayer("vanilla-no-return", { x: 0, y: 64, z: 0 });
  setMainhand(p, vanilla(1), 0);
  p.health.currentValue = 2;
  advance(1);

  const result = triggerHurt(p, {
    damage: 5,
    cause: "entityAttack",
    skipBefore: true,
    skipHealEvent: true,
  });
  assert.equal(result.canceled, false);
  assert.equal(result.consumed, true, "ванильный тотем израсходован");
  assert.equal(p.container.getItem(0), undefined, "слот пуст сразу после срабатывания");

  advance(10);
  assert.equal(p.container.getItem(0), undefined, "тотем не возвращён ни контролем, ни событиями");
  assert.equal(state.messages.length, 0, "в чат ничего не пишется");
  assert.ok(!hasMessage("Ошибка"));
});

await test("ошибка переноса из пустоты пишется в чат, но игрок всё равно спасён", () => {
  resetWorld();
  const p = addPlayer("error-void", { x: 0, y: -100, z: 0 });
  setMainhand(p, custom(1), 0);
  p.teleportError = new Error("teleport failed");

  const result = triggerHurt(p, { damage: 100000, cause: "void" });
  assert.equal(result.canceled, true);
  advance(1);

  assert.ok(hasMessage("Ошибка"), "в чат должна уйти ошибка");
  assert.ok(hasMessage("перенос из пустоты"), "должен быть указан этап ошибки");
  assert.ok(hasMessage("teleport failed"), "должна быть причина ошибки");
  assertTotemEffects(p);
  const held = p.container.getItem(0);
  assert.ok(held && held.typeId === C.CUSTOM_TOTEM_ID && held.amount === 1, "тотем остался в руке");
});

await test("два смертельных удара подряд без паузы: обе смерти отменены, игрок жив, тотем на месте", () => {
  resetWorld();
  const p = addPlayer("double-hit", { x: 0, y: 64, z: 0 });
  setMainhand(p, custom(1), 0);
  p.health.currentValue = 2;

  const first = triggerHurt(p, { damage: 10, cause: "entityAttack" });
  const second = triggerHurt(p, { damage: 10, cause: "entityAttack" });
  assert.equal(first.canceled, true, "первый смертельный удар отменён");
  assert.equal(first.consumed, false);
  assert.equal(second.canceled, true, "второй смертельный удар отменён без паузы");
  assert.equal(second.consumed, false);
  advance(1);

  assert.equal(p.health.currentValue, 1, "игрок жив, здоровье 1");
  assertTotemEffects(p);
  const held = p.container.getItem(0);
  assert.ok(held && held.typeId === C.CUSTOM_TOTEM_ID && held.amount === 1, "тотем на месте");
  assert.equal(state.messages.length, 0, "в чат ничего не пишется");
  assert.ok(!hasMessage("Ошибка"));
});

await test("два смертельных удара через 1 тик: тотем срабатывает оба раза, перезарядки нет", () => {
  resetWorld();
  const p = addPlayer("double-hit-ticks", { x: 0, y: 64, z: 0 });
  setMainhand(p, custom(1), 0);
  p.health.currentValue = 2;

  const first = triggerHurt(p, { damage: 20, cause: "entityAttack" });
  assert.equal(first.canceled, true);
  advance(1);
  assert.equal(p.health.currentValue, 1);

  const second = triggerHurt(p, { damage: 20, cause: "entityAttack" });
  assert.equal(second.canceled, true, "второй удар через тик тоже отменён");
  advance(1);

  assert.equal(p.health.currentValue, 1, "игрок жив после второго удара");
  assertTotemEffects(p);
  const held = p.container.getItem(0);
  assert.ok(held && held.typeId === C.CUSTOM_TOTEM_ID && held.amount === 1, "тотем на месте");
  assert.equal(state.messages.length, 0, "в чат ничего не пишется");
  assert.ok(!hasMessage("Ошибка"));
});

await test("удар, который проходит сквозь остаток поглощения, тоже отменяется", () => {
  resetWorld();
  const p = addPlayer("depleted-absorption", { x: 0, y: 64, z: 0 });
  setMainhand(p, custom(1), 0);
  p.health.currentValue = 2;

  const first = triggerHurt(p, { damage: 20, cause: "entityAttack" });
  assert.equal(first.canceled, true);
  advance(1);
  assert.equal(p.health.currentValue, 1);
  assert.ok(p.effects.has("absorption"), "поглощение II выдано");

  // Старый код считал удар 2 при здоровье 1 и поглощении II несмертельным
  // (2 < 1 + 8) и пропускал его. Теперь удар отменяется.
  const second = triggerHurt(p, { damage: 2, cause: "entityAttack" });
  assert.equal(second.canceled, true, "удар 2 при здоровье 1 должен быть отменён");
  advance(1);

  assert.equal(p.health.currentValue, 1, "игрок жив");
  assertTotemEffects(p);
  const held = p.container.getItem(0);
  assert.ok(held && held.typeId === C.CUSTOM_TOTEM_ID && held.amount === 1, "тотем на месте");
  assert.equal(state.messages.length, 0, "в чат ничего не пишется");
});

await test("серия ударов каждый тик: 100 смертельных ударов подряд, игрок жив, тотем на месте", () => {
  resetWorld();
  const p = addPlayer("every-tick", { x: 0, y: 64, z: 0 });
  setMainhand(p, custom(1), 0);
  p.health.currentValue = 2;

  for (let i = 0; i < 100; i++) {
    const result = triggerHurt(p, { damage: 20, cause: "entityAttack" });
    assert.equal(result.canceled, true, "удар " + (i + 1) + " должен быть отменён");
    assert.equal(result.consumed, false);
    advance(1);
    assert.equal(p.health.currentValue, 1, "игрок жив после удара " + (i + 1));
    assert.equal(state.messages.length, 0, "в чат ничего не пишется после удара " + (i + 1));
  }

  assertTotemEffects(p);
  const held = p.container.getItem(0);
  assert.ok(held && held.typeId === C.CUSTOM_TOTEM_ID && held.amount === 1, "тотем на месте");
  assert.equal(state.messages.length, 0, "в чат ничего не пишется");
  assert.ok(!hasMessage("Ошибка"));
});

await test("запасное спасение после удара, если beforeEvent не пришёл: игрок жив, тотем на месте", () => {
  resetWorld();
  const p = addPlayer("after-fallback", { x: 0, y: 64, z: 0 });
  setMainhand(p, custom(1), 0);
  p.health.currentValue = 2;

  const result = triggerHurt(p, {
    damage: 10,
    cause: "entityAttack",
    skipBefore: true,
  });
  assert.equal(result.canceled, false, "beforeEvent не пришёл");
  assert.equal(p.health.currentValue, 1, "после события игрок спасён");
  assertTotemEffects(p);
  const held = p.container.getItem(0);
  assert.ok(held && held.typeId === C.CUSTOM_TOTEM_ID && held.amount === 1, "тотем на месте");
  assert.equal(state.messages.length, 0, "в чат ничего не пишется");
  advance(1);
  assert.equal(p.health.currentValue, 1);
  assert.ok(!hasMessage("Ошибка"));
});

await test("контроль здоровья каждый тик: здоровье 0 при Бесконечном тотеме в руке — спасает", () => {
  resetWorld();
  const p = addPlayer("watchdog", { x: 0, y: 64, z: 0 });
  setMainhand(p, custom(1), 0);
  p.health.currentValue = 0;

  advance(1);

  assert.equal(p.health.currentValue, 1, "здоровье восстановлено");
  assertTotemEffects(p);
  const held = p.container.getItem(0);
  assert.ok(held && held.typeId === C.CUSTOM_TOTEM_ID && held.amount === 1, "тотем на месте");
  assert.equal(state.messages.length, 0, "в чат ничего не пишется");
  assert.ok(!hasMessage("Ошибка"));
});

await test("контроль здоровья каждый тик не трогает ванильный тотем", () => {
  resetWorld();
  const p = addPlayer("watchdog-vanilla", { x: 0, y: 64, z: 0 });
  setMainhand(p, vanilla(1), 0);
  p.health.currentValue = 0;

  advance(1);

  assert.equal(p.health.currentValue, 0, "ванильный тотем скрипт не спасает");
  assert.equal(p.container.getItem(0).typeId, C.VANILLA_TOTEM_ID);
  assert.equal(state.messages.length, 0, "в чат ничего не пишется");
});

await test("при уроне и срабатывании тотема в чат и на экран ничего не пишется (ни строки над хотбаром)", () => {
  resetWorld();
  const p = addPlayer("no-chat", { x: 0, y: 64, z: 0 });
  setMainhand(p, custom(1), 0);
  p.health.currentValue = 20;

  // Несмертельный удар.
  const light = triggerHurt(p, { damage: 3, cause: "entityAttack" });
  assert.equal(light.canceled, false);
  advance(1);
  assert.equal(p.health.currentValue, 17);
  assert.equal(state.messages.length, 0, "после несмертельного удара в чат ничего не пишется");

  // Смертельный удар.
  const fatal = triggerHurt(p, { damage: 100, cause: "entityAttack" });
  assert.equal(fatal.canceled, true);
  advance(1);
  assert.equal(state.messages.length, 0, "после срабатывания тотема в чат ничего не пишется");
  assert.equal(p.messages.length, 0, "игроку в чат ничего не пишется");
  assert.equal(p.actionBars.length, 0, "над хотбаром ничего не показывается");
  assertTotemEffects(p);

  // Ещё один смертельный удар подряд.
  const fatal2 = triggerHurt(p, { damage: 100, cause: "entityAttack" });
  assert.equal(fatal2.canceled, true);
  advance(1);
  assert.equal(state.messages.length, 0, "после второго срабатывания в чат ничего не пишется");
  const held = p.container.getItem(0);
  assert.ok(held && held.typeId === C.CUSTOM_TOTEM_ID && held.amount === 1, "тотем на месте");
});

await test("приветствие при входе: метка, версия 1.6.0, API и правило расхода ванильного тотема", () => {
  resetWorld();
  const p = addPlayer("greet", { x: 0, y: 64, z: 0 });
  triggerSpawn(p, true);
  assert.ok(hasMessage("[Бесконечный тотем]"));
  assert.ok(hasMessage("Скрипт загружен"));
  assert.ok(hasMessage("Версия аддона " + C.ADDON_VERSION));
  assert.equal(C.ADDON_VERSION, "1.6.0");
  assert.ok(hasMessage("API @minecraft/server 2.12.0"));
  assert.ok(hasMessage("Тотем бессмертия расходуется как в ваниле"));
  assert.ok(hasMessage("без перезарядки"));
  assert.equal(countMessages("Скрипт загружен"), 1, "приветствие показывается один раз");
  triggerSpawn(p, true);
  assert.equal(countMessages("Скрипт загружен"), 1, "повторный спавн не дублирует приветствие");
});

await test("приветствие при входе в мир (playerJoin), если playerSpawn не сработал", () => {
  resetWorld();
  const p = addPlayer("greet-join", { x: 0, y: 64, z: 0 });
  triggerJoin(p);
  advance(20);
  assert.equal(countMessages("Скрипт загружен"), 1, "приветствие по playerJoin отправлено");
  assert.ok(hasMessage("Версия аддона " + C.ADDON_VERSION));
});

await test("логика: счётчик спасений, строка lore, радиус волны и вектор отброса", () => {
  assert.equal(L.incrementSaveCount(undefined), 1);
  assert.equal(L.incrementSaveCount(0), 1);
  assert.equal(L.incrementSaveCount(2), 3);
  assert.equal(L.incrementSaveCount(-5), 1);
  assert.equal(L.incrementSaveCount(NaN), 1);
  assert.equal(L.incrementSaveCount("x"), 1);
  assert.equal(L.formatSaveLore(0), "Спасений: 0");
  assert.equal(L.formatSaveLore(3), "Спасений: 3");
  assert.equal(L.formatSaveLore(undefined), "Спасений: 0");

  assert.equal(L.isInWaveRadius({ x: 0, y: 64, z: 0 }, { x: 3, y: 64, z: 4 }, 5), true);
  assert.equal(L.isInWaveRadius({ x: 0, y: 64, z: 0 }, { x: 5, y: 64, z: 0 }, 5), true);
  assert.equal(L.isInWaveRadius({ x: 0, y: 64, z: 0 }, { x: 5.01, y: 64, z: 0 }, 5), false);
  assert.equal(L.isInWaveRadius({ x: 0, y: 64, z: 0 }, { x: 0, y: 70, z: 0 }, 5), false);
  assert.equal(L.isInWaveRadius({ x: 0, y: 64, z: 0 }, undefined, 5), false);

  const kb = L.knockbackVector({ x: 0, y: 64, z: 0 }, { x: 3, y: 64, z: 4 }, 1.5);
  assert.ok(Math.abs(kb.x - 0.9) < 1e-9, "отброс по X направлен наружу");
  assert.ok(Math.abs(kb.z - 1.2) < 1e-9, "отброс по Z направлен наружу");
  assert.ok(Math.abs(Math.hypot(kb.x, kb.z) - 1.5) < 1e-9, "длина отброса равна силе");
  const same = L.knockbackVector({ x: 1, y: 64, z: 1 }, { x: 1, y: 64, z: 1 }, 2);
  assert.deepEqual(same, { x: 2, z: 0 });
});

await test("счётчик спасений: число хранится на предмете, lore «Спасений: N» растёт после каждого срабатывания", () => {
  resetWorld();
  const p = addPlayer("counter", { x: 0, y: 64, z: 0 });
  setMainhand(p, custom(1), 0);
  p.health.currentValue = 2;

  const first = triggerHurt(p, { damage: 5, cause: "entityAttack" });
  assert.equal(first.canceled, true);
  advance(1);

  let held = p.container.getItem(0);
  assert.ok(held && held.typeId === C.CUSTOM_TOTEM_ID && held.amount === 1, "тотем на месте");
  assert.equal(held.getDynamicProperty(C.SAVE_COUNT_PROPERTY), 1, "счётчик на предмете = 1");
  assert.deepEqual(held.getLore(), ["Спасений: 1"], "lore показывает 1 спасение");

  const second = triggerHurt(p, { damage: 5, cause: "entityAttack" });
  assert.equal(second.canceled, true);
  advance(1);

  held = p.container.getItem(0);
  assert.ok(held && held.typeId === C.CUSTOM_TOTEM_ID && held.amount === 1, "тотем всё ещё на месте");
  assert.equal(held.getDynamicProperty(C.SAVE_COUNT_PROPERTY), 2, "счётчик на предмете = 2");
  assert.deepEqual(held.getLore(), ["Спасений: 2"], "lore показывает 2 спасения");
  assert.equal(state.messages.length, 0, "в чат ничего не пишется");
  assert.ok(!hasMessage("Ошибка"), "не должно быть ошибок");
});

await test("счётчик спасений во второй руке и у каждого экземпляра свой", () => {
  resetWorld();
  const p = addPlayer("counter-off", { x: 0, y: 64, z: 0 });
  setOffhand(p, custom(1));
  p.container.setItem(5, custom(1));
  p.health.currentValue = 2;

  triggerHurt(p, { damage: 5, cause: "entityAttack" });
  advance(1);

  const off = getOffhand(p);
  assert.ok(off && off.typeId === C.CUSTOM_TOTEM_ID, "тотем во второй руке на месте");
  assert.equal(off.getDynamicProperty(C.SAVE_COUNT_PROPERTY), 1, "счётчик второй руки = 1");
  assert.deepEqual(off.getLore(), ["Спасений: 1"]);
  const inventoryTotem = p.container.getItem(5);
  assert.equal(inventoryTotem.getDynamicProperty(C.SAVE_COUNT_PROPERTY), undefined, "у другого экземпляра свой счётчик");
  assert.deepEqual(inventoryTotem.getLore(), [], "у другого экземпляра своя lore");
  assert.equal(state.messages.length, 0, "в чат ничего не пишется");
});

await test("счётчик спасений: запасное хранение в мире, если предмет не принимает свойство", () => {
  resetWorld();
  const p = addPlayer("counter-fallback", { x: 0, y: 64, z: 0 });
  const item = custom(1);
  item.failDynamicProperty = true;
  setMainhand(p, item, 0);
  p.health.currentValue = 2;

  triggerHurt(p, { damage: 5, cause: "entityAttack" });
  advance(1);

  const fbKey = C.SAVE_FALLBACK_PROPERTY_PREFIX + p.id;
  assert.equal(state.worldProps.get(fbKey), 1, "запасной счётчик в мире = 1");
  let held = p.container.getItem(0);
  assert.ok(held && held.typeId === C.CUSTOM_TOTEM_ID && held.amount === 1, "тотем на месте");
  assert.equal(held.getDynamicProperty(C.SAVE_COUNT_PROPERTY), undefined, "на предмете свойства нет");
  assert.deepEqual(held.getLore(), ["Спасений: 1"], "lore всё равно обновлена");

  triggerHurt(p, { damage: 5, cause: "entityAttack" });
  advance(1);
  assert.equal(state.worldProps.get(fbKey), 2, "запасной счётчик в мире = 2");
  held = p.container.getItem(0);
  assert.deepEqual(held.getLore(), ["Спасений: 2"]);
  assert.equal(state.messages.length, 0, "в чат ничего не пишется");
});

await test("волна при спасении: урон 10 и отброс наружу в радиусе 5 блоков, владелец не задет, частицы и звук", () => {
  resetWorld();
  const p = addPlayer("wave-owner", { x: 0, y: 64, z: 0 });
  setMainhand(p, custom(1), 0);
  p.health.currentValue = 2;
  const nearMob = addMob({ x: 3, y: 64, z: 0 });
  const cornerMob = addMob({ x: 0, y: 64, z: -4 });
  const farMob = addMob({ x: 6, y: 64, z: 0 });
  const edgeMob = addMob({ x: 0, y: 64, z: 5 });
  const nearPlayer = addPlayer("wave-other", { x: 0, y: 64, z: 2 });
  const itemEntity = addMob({ x: 1, y: 64, z: 0 }, { typeId: "minecraft:item", hasHealth: false });

  const result = triggerHurt(p, { damage: 5, cause: "entityAttack" });
  assert.equal(result.canceled, true, "смертельный удар по-прежнему отменён");
  advance(1);

  assert.equal(nearMob.damages.length, 1, "ближний моб получил урон");
  assert.equal(nearMob.damages[0].amount, 10, "урон 10 единиц (5 сердец)");
  assert.equal(nearMob.damages[0].damagingEntity, p, "источник урона — владелец тотема");
  assert.equal(nearMob.knockbacks.length, 1, "ближний моб отброшен");
  const kb = nearMob.knockbacks[0];
  assert.ok(Math.abs(kb.horizontalForce.x - C.WAVE_STRENGTH) < 1e-9, "отброс ближнего моба по X наружу");
  assert.equal(kb.horizontalForce.z, 0);
  assert.equal(kb.verticalStrength, C.WAVE_VERTICAL_STRENGTH);

  assert.equal(cornerMob.damages.length, 1, "моб на расстоянии 4 в радиусе");
  assert.ok(Math.abs(cornerMob.knockbacks[0].horizontalForce.z + C.WAVE_STRENGTH) < 1e-9, "отброс по -Z наружу");
  assert.equal(edgeMob.damages.length, 1, "моб ровно на радиусе 5 задет");
  assert.equal(edgeMob.knockbacks[0].horizontalForce.z, C.WAVE_STRENGTH);
  assert.equal(farMob.damages.length, 0, "моб на расстоянии 6 не задет");
  assert.equal(farMob.knockbacks.length, 0, "моб на расстоянии 6 не отброшен");

  assert.equal(nearPlayer.damages.length, 1, "другой игрок в радиусе задет");
  assert.equal(nearPlayer.damages[0].amount, 10);
  assert.equal(nearPlayer.damages[0].damagingEntity, p, "источник урона по игроку — владелец тотема");
  assert.equal(nearPlayer.health.currentValue, 10, "урон волны прошёл другому игроку");
  assert.equal(nearPlayer.knockbacks.length, 1, "другой игрок отброшен");
  assert.ok(Math.abs(nearPlayer.knockbacks[0].horizontalForce.z - C.WAVE_STRENGTH) < 1e-9, "отброс игрока по +Z наружу");
  assert.equal(nearPlayer.knockbacks[0].horizontalForce.x, 0);
  assert.equal(p.damages.length, 0, "владелец тотема не получает урон волны");
  assert.equal(p.knockbacks.length, 0, "владелец тотема не отброшен");
  assert.equal(p.health.currentValue, 1, "здоровье владельца 1");
  assert.equal(itemEntity.damages.length, 0, "сущность без здоровья пропущена");

  assert.equal(nearMob.damages.length + cornerMob.damages.length + edgeMob.damages.length, 3);
  assert.equal(state.messages.length, 0, "в чат ничего не пишется");
  assert.ok(!hasMessage("Ошибка"), "не должно быть ошибок");

  const ring = state.particles.filter(
    (particle) => particle.id === C.WAVE_PARTICLE && Math.abs(particle.location.y - 64.5) < 1e-6
  );
  assert.equal(ring.length, C.WAVE_PARTICLE_COUNT, "частицы волны по окружности");
  for (const particle of ring) {
    const distance = Math.hypot(particle.location.x, particle.location.z);
    assert.ok(Math.abs(distance - C.WAVE_RADIUS) < 1e-6, "частица на окружности радиуса 5");
  }
  assert.ok(state.sounds.some((sound) => sound.id === C.WAVE_SOUND), "звук волны есть");
  assert.ok(p.sounds.some((sound) => sound.id === C.TOTEM_SOUND), "звук тотема остался");
});

await test("волна: отброс через запасной импульс, если applyKnockback не поддерживается", () => {
  resetWorld();
  const p = addPlayer("wave-impulse", { x: 0, y: 64, z: 0 });
  setMainhand(p, custom(1), 0);
  p.health.currentValue = 2;
  const mob = addMob({ x: 0, y: 64, z: 3 });
  mob.knockbackError = new Error("knockback unsupported");

  triggerHurt(p, { damage: 5, cause: "entityAttack" });
  advance(1);

  assert.equal(mob.knockbacks.length, 0);
  assert.equal(mob.impulses.length, 1, "применён запасной импульс");
  assert.ok(Math.abs(mob.impulses[0].z - C.WAVE_STRENGTH) < 1e-9, "импульс направлен от игрока (наружу)");
  assert.equal(mob.impulses[0].y, C.WAVE_VERTICAL_STRENGTH);
  assert.equal(mob.damages.length, 1, "урон нанесён");
  assert.equal(mob.damages[0].amount, 10);
  assert.equal(state.messages.length, 0, "в чат ничего не пишется");
});

await test("волна и счётчик при каждом спасении: две волны, счётчик 2, владелец цел", () => {
  resetWorld();
  const p = addPlayer("wave-twice", { x: 10, y: 64, z: 20 });
  setMainhand(p, custom(1), 0);
  p.health.currentValue = 2;
  const mob = addMob({ x: 12, y: 64, z: 20 });

  triggerHurt(p, { damage: 5, cause: "entityAttack" });
  advance(1);
  triggerHurt(p, { damage: 5, cause: "entityAttack" });
  advance(1);

  assert.equal(mob.damages.length, 2, "волна сработала дважды");
  assert.deepEqual(mob.damages.map((d) => d.amount), [10, 10]);
  assert.equal(mob.knockbacks.length, 2);
  const held = p.container.getItem(0);
  assert.equal(held.getDynamicProperty(C.SAVE_COUNT_PROPERTY), 2);
  assert.deepEqual(held.getLore(), ["Спасений: 2"]);
  assert.equal(p.damages.length, 0);
  assert.equal(state.messages.length, 0, "в чат ничего не пишется");
  assert.ok(!hasMessage("Ошибка"));
});

await test("урон волны не запускает новую волну: два игрока с тотемами рядом, счётчики растут один раз", () => {
  resetWorld();
  const a = addPlayer("loop-a", { x: 0, y: 64, z: 0 });
  const b = addPlayer("loop-b", { x: 4, y: 64, z: 0 });
  setMainhand(a, custom(1), 0);
  setMainhand(b, custom(1), 0);
  a.health.currentValue = 2;
  b.health.currentValue = 1;
  const mobNearB = addMob({ x: 9, y: 64, z: 0 });

  const result = triggerHurt(a, { damage: 5, cause: "entityAttack" });
  assert.equal(result.canceled, true, "смертельный удар по A отменён");
  advance(1);
  advance(20);

  // A спасён и запустил волну; B задет волной, его тотем спас B, но новую
  // волну это не запускает. Цикл остановлен.
  assert.equal(a.health.currentValue, 1, "A жив");
  assert.equal(b.health.currentValue, 1, "B спасён своим тотемом");
  assert.equal(b.damages.length, 1, "B получил ровно один удар волны");
  assert.equal(b.damages[0].amount, 10);
  assert.equal(b.damages[0].damagingEntity, a, "источник урона — владелец тотема A");
  assert.equal(a.damages.length, 0, "A не получил ответную волну");
  assert.equal(mobNearB.damages.length, 0, "волна от B по мобу не пошла");

  const heldA = a.container.getItem(0);
  const heldB = b.container.getItem(0);
  assert.ok(heldA && heldA.typeId === C.CUSTOM_TOTEM_ID, "тотем A на месте");
  assert.ok(heldB && heldB.typeId === C.CUSTOM_TOTEM_ID, "тотем B на месте");
  assert.equal(heldA.getDynamicProperty(C.SAVE_COUNT_PROPERTY), 1, "счётчик A = 1");
  assert.equal(heldB.getDynamicProperty(C.SAVE_COUNT_PROPERTY), 1, "счётчик B = 1");
  assert.deepEqual(heldB.getLore(), ["Спасений: 1"]);
  assert.equal(state.messages.length, 0, "в чат ничего не пишется");
  assert.ok(!hasMessage("Ошибка"), "не должно быть ошибок");
});

console.log("\nИтого: " + passed + " прошло, " + failed + " упало.");
if (failed > 0) process.exitCode = 1;
