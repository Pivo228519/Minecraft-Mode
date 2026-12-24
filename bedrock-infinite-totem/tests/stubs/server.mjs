// Заглушка @minecraft/server 2.12.0 (стабильный API) для тестов без Minecraft.

export const state = {
  tick: 0,
  messages: [],
  particles: [],
  sounds: [],
  immediates: [],
  timeouts: [],
  intervals: [],
  nextTimerId: 1,
  worldProps: new Map(),
  players: [],
  mobs: [],
  nextMobId: 1,
  handlers: {
    entityHurtBefore: [],
    entityHurtAfter: [],
    entityHeal: [],
    playerSpawn: [],
    playerJoin: [],
    playerLeave: [],
  },
};

export const EquipmentSlot = {
  Head: "Head",
  Chest: "Chest",
  Legs: "Legs",
  Feet: "Feet",
  Mainhand: "Mainhand",
  Offhand: "Offhand",
};

export class ItemStack {
  constructor(typeId, amount = 1) {
    this.typeId = typeId;
    this.amount = amount;
    this.lore = [];
    this.props = new Map();
    this.failDynamicProperty = false;
  }
  clone() {
    const copy = new ItemStack(this.typeId, this.amount);
    copy.lore = this.lore.slice();
    copy.props = new Map(this.props);
    copy.failDynamicProperty = this.failDynamicProperty;
    return copy;
  }
  getLore() {
    return this.lore.slice();
  }
  setLore(lines) {
    if (lines === undefined || lines === null || lines.length === 0) {
      this.lore = [];
      return;
    }
    this.lore = lines.map((line) => String(line));
  }
  getDynamicProperty(id) {
    return this.props.get(id);
  }
  setDynamicProperty(id, value) {
    if (this.failDynamicProperty) {
      throw new Error("item does not support dynamic properties");
    }
    if (value === undefined || value === null) {
      this.props.delete(id);
      return;
    }
    this.props.set(id, value);
  }
}

class Container {
  constructor(size = 36) {
    this.size = size;
    this.slots = new Array(size).fill(undefined);
    this.failSet = false;
  }
  getItem(slot) {
    return this.slots[slot];
  }
  setItem(slot, stack) {
    if (this.failSet) throw new Error("container setItem failed");
    this.slots[slot] = stack;
  }
  addItem(stack) {
    const index = this.slots.findIndex((slot) => slot === undefined);
    if (index < 0) return stack;
    this.slots[index] = stack;
    return undefined;
  }
}

class Dimension {
  constructor(id, minY, maxY) {
    this.id = id;
    this.heightRange = { min: minY, max: maxY };
    this.surfaceY = 64;
    this.blockRule = null;
    this.spawnedItems = [];
  }
  getBlock(location) {
    if (this.blockRule) return this.blockRule(location);
    const y = Math.floor(location.y);
    if (y > this.surfaceY) {
      return { typeId: "minecraft:air", isAir: true, isLiquid: false, location: { ...location }, dimension: this };
    }
    return { typeId: "minecraft:stone", isAir: false, isLiquid: false, location: { ...location }, dimension: this };
  }
  spawnParticle(id, location) {
    state.particles.push({ id, location: { ...location }, tick: state.tick });
  }
  spawnItem(stack, location) {
    this.spawnedItems.push({ stack, location: { ...location }, tick: state.tick });
  }
  playSound(id, location, options) {
    state.sounds.push({ id, location: { ...location }, options: { ...(options || {}) }, tick: state.tick });
  }
  getEntities(options = {}) {
    const origin = options.location;
    const maxDistance = typeof options.maxDistance === "number" ? options.maxDistance : Infinity;
    const all = [...state.players, ...state.mobs].filter((entity) => entity.dimension === this);
    if (!origin) return all;
    return all.filter((entity) => {
      const loc = entity.location;
      const dx = loc.x - origin.x;
      const dy = loc.y - origin.y;
      const dz = loc.z - origin.z;
      return Math.sqrt(dx * dx + dy * dy + dz * dz) <= maxDistance;
    });
  }
}

state.overworld = new Dimension("minecraft:overworld", -64, 320);
state.nether = new Dimension("minecraft:nether", 0, 256);

function createPlayer(id, location = { x: 0, y: 64, z: 0 }, dimension = state.overworld) {
  const container = new Container(36);
  const offhand = { stack: undefined };
  const health = {
    currentValue: 20,
    setCurrentValue(value) {
      this.currentValue = value;
      return true;
    },
  };
  const effects = new Map();

  const equippable = {
    getEquipment(slot) {
      if (slot === EquipmentSlot.Mainhand) return container.getItem(player.selectedSlotIndex);
      if (slot === EquipmentSlot.Offhand) return offhand.stack;
      return undefined;
    },
    setEquipment(slot, stack) {
      if (slot === EquipmentSlot.Mainhand) {
        container.setItem(player.selectedSlotIndex, stack);
        return true;
      }
      if (slot === EquipmentSlot.Offhand) {
        offhand.stack = stack;
        return true;
      }
      return false;
    },
  };

  const player = {
    id,
    name: "Player_" + id,
    typeId: "minecraft:player",
    location: { ...location },
    dimension,
    selectedSlotIndex: 0,
    valid: true,
    health,
    effects,
    container,
    messages: [],
    actionBars: [],
    teleports: [],
    sounds: [],
    damages: [],
    knockbacks: [],
    impulses: [],
    velocityClears: 0,
    applyDamage(amount, options) {
      this.damages.push({
        amount,
        cause: options && options.cause,
        damagingEntity: options && options.damagingEntity,
      });
      const result = triggerHurt(this, {
        damage: amount,
        cause: options && options.cause,
        damagingEntity: options && options.damagingEntity,
      });
      return !result.canceled;
    },
    applyKnockback(horizontalForce, verticalStrength) {
      this.knockbacks.push({ horizontalForce: { ...horizontalForce }, verticalStrength });
    },
    applyImpulse(vector) {
      this.impulses.push({ ...vector });
    },
    isValid() {
      return this.valid;
    },
    getComponent(name) {
      if (name === "minecraft:health") return this.health;
      if (name === "minecraft:inventory") return { container: this.container };
      if (name === "minecraft:equippable") return equippable;
      return undefined;
    },
    getEffect(typeId) {
      return this.effects.get(typeId);
    },
    getEffects() {
      return Array.from(this.effects.values());
    },
    addEffect(typeId, duration, options) {
      const effect = {
        typeId,
        duration,
        amplifier: options && typeof options.amplifier === "number" ? options.amplifier : 0,
      };
      this.effects.set(typeId, effect);
      return effect;
    },
    removeEffect(typeId) {
      return this.effects.delete(typeId);
    },
    teleport(location, options) {
      if (this.teleportError) throw this.teleportError;
      this.teleports.push({ location: { ...location }, options: { ...(options || {}) } });
      this.location = { ...location };
      if (options && options.dimension) this.dimension = options.dimension;
    },
    clearVelocity() {
      this.velocityClears++;
    },
    playSound(id, options) {
      this.sounds.push({ id, options: { ...(options || {}) }, tick: state.tick });
    },
    sendMessage(text) {
      const value = String(text);
      this.messages.push(value);
      state.messages.push({ text: value, target: this.id, tick: state.tick });
    },
    onScreenDisplay: {
      setActionBar(text) {
        player.actionBars.push(String(text));
      },
      setTitle() {},
    },
  };
  return player;
}

export function addPlayer(id, location, dimension) {
  const player = createPlayer(id, location, dimension);
  state.players.push(player);
  return player;
}

export function setMainhand(player, stack, slot = 0) {
  player.selectedSlotIndex = slot;
  player.container.setItem(slot, stack);
}

export function addMob(location = { x: 0, y: 64, z: 0 }, options = {}) {
  const mob = {
    id: "mob-" + state.nextMobId++,
    typeId: options.typeId || "minecraft:zombie",
    location: { ...location },
    dimension: options.dimension || state.overworld,
    valid: true,
    damages: [],
    knockbacks: [],
    impulses: [],
    knockbackError: null,
    impulseError: null,
    hasHealth: options.hasHealth !== false,
    isValid() {
      return this.valid;
    },
    getComponent(name) {
      if (name === "minecraft:health") return this.hasHealth ? {} : undefined;
      return undefined;
    },
    applyDamage(amount, damageOptions) {
      this.damages.push({
        amount,
        cause: damageOptions && damageOptions.cause,
        damagingEntity: damageOptions && damageOptions.damagingEntity,
      });
      return true;
    },
    applyKnockback(horizontalForce, verticalStrength) {
      if (this.knockbackError) throw this.knockbackError;
      this.knockbacks.push({
        horizontalForce: { ...horizontalForce },
        verticalStrength,
      });
    },
    applyImpulse(vector) {
      if (this.impulseError) throw this.impulseError;
      this.impulses.push({ ...vector });
    },
  };
  state.mobs.push(mob);
  return mob;
}

export function setOffhand(player, stack) {
  const eq = player.getComponent("minecraft:equippable");
  eq.setEquipment(EquipmentSlot.Offhand, stack);
}

export function getOffhand(player) {
  const eq = player.getComponent("minecraft:equippable");
  return eq.getEquipment(EquipmentSlot.Offhand);
}

export function resetWorld() {
  state.tick = 0;
  state.players = [];
  state.mobs = [];
  state.nextMobId = 1;
  state.messages = [];
  state.particles = [];
  state.sounds = [];
  state.worldProps = new Map();
  state.immediates = [];
  state.timeouts = [];
  // Интервалы, подписанные скриптом при загрузке, сохраняем и перезапускаем.
  for (const interval of state.intervals) {
    interval.nextDue = interval.ticks;
  }
  state.nextTimerId = 1;
  state.overworld.surfaceY = 64;
  state.overworld.blockRule = null;
  state.overworld.spawnedItems = [];
  state.nether.surfaceY = 64;
  state.nether.blockRule = null;
  state.nether.spawnedItems = [];
}

export const world = {
  sendMessage(text) {
    state.messages.push({ text: String(text), target: "world", tick: state.tick });
  },
  getDynamicProperty(id) {
    return state.worldProps.get(id);
  },
  setDynamicProperty(id, value) {
    if (value === undefined || value === null) {
      state.worldProps.delete(id);
      return;
    }
    state.worldProps.set(id, value);
  },
  getAllPlayers() {
    return state.players.slice();
  },
  getDimension(id) {
    if (id === "minecraft:overworld" || id === "overworld") return state.overworld;
    if (id === "minecraft:nether" || id === "nether") return state.nether;
    throw new Error("Unknown dimension " + id);
  },
  beforeEvents: {
    entityHurt: {
      subscribe(fn) {
        state.handlers.entityHurtBefore.push(fn);
      },
    },
  },
  afterEvents: {
    entityHurt: {
      subscribe(fn) {
        state.handlers.entityHurtAfter.push(fn);
      },
    },
    entityHeal: {
      subscribe(fn) {
        state.handlers.entityHeal.push(fn);
      },
    },
    playerSpawn: {
      subscribe(fn) {
        state.handlers.playerSpawn.push(fn);
      },
    },
    playerJoin: {
      subscribe(fn) {
        state.handlers.playerJoin.push(fn);
      },
    },
    playerLeave: {
      subscribe(fn) {
        state.handlers.playerLeave.push(fn);
      },
    },
  },
};

export const system = {
  get currentTick() {
    return state.tick;
  },
  run(callback) {
    state.immediates.push(callback);
  },
  runTimeout(callback, ticks = 0) {
    const id = state.nextTimerId++;
    state.timeouts.push({ id, callback, due: state.tick + Math.max(0, ticks) });
    return id;
  },
  clearRunTimeout(id) {
    state.timeouts = state.timeouts.filter((timeout) => timeout.id !== id);
  },
  runInterval(callback, ticks = 1) {
    const id = state.nextTimerId++;
    state.intervals.push({ id, callback, ticks: Math.max(1, ticks), nextDue: state.tick + Math.max(1, ticks) });
    return id;
  },
  clearRunInterval(id) {
    state.intervals = state.intervals.filter((interval) => interval.id !== id);
  },
};

export function advance(ticks = 1) {
  for (let i = 0; i < ticks; i++) {
    state.tick++;

    const due = state.timeouts.filter((timeout) => timeout.due <= state.tick);
    state.timeouts = state.timeouts.filter((timeout) => timeout.due > state.tick);
    due.sort((a, b) => a.due - b.due || a.id - b.id);
    for (const timeout of due) timeout.callback();

    for (const interval of state.intervals.slice()) {
      if (state.tick >= interval.nextDue) {
        interval.nextDue += interval.ticks;
        interval.callback();
      }
    }

    let guard = 0;
    while (state.immediates.length > 0 && guard < 1000) {
      guard++;
      const callback = state.immediates.shift();
      callback();
    }
  }
}

function absorptionFromEffects(player) {
  const effect = player.effects.get("absorption");
  if (!effect) return 0;
  return (effect.amplifier + 1) * 4;
}

function findVanillaTotem(player) {
  const main = player.container.getItem(player.selectedSlotIndex);
  if (main && main.typeId === "minecraft:totem_of_undying" && main.amount > 0) {
    return { hand: "main", slot: player.selectedSlotIndex };
  }
  const off = getOffhand(player);
  if (off && off.typeId === "minecraft:totem_of_undying" && off.amount > 0) {
    return { hand: "off" };
  }
  return undefined;
}

function consumeVanillaTotem(player, held) {
  if (held.hand === "main") {
    const stack = player.container.getItem(held.slot);
    stack.amount -= 1;
    if (stack.amount <= 0) player.container.setItem(held.slot, undefined);
    return;
  }
  const stack = getOffhand(player);
  stack.amount -= 1;
  if (stack.amount <= 0) setOffhand(player, undefined);
}

export function triggerHeal(player, cause = "TotemOfUndying") {
  for (const fn of state.handlers.entityHeal.slice()) {
    fn({
      healedEntity: player,
      healing: 1,
      healSource: { cause },
    });
  }
}

// Имитирует удар: beforeEvents.entityHurt → ванильная обработка → afterEvents.entityHurt.
// options.skipBefore — событие before не приходит (проверка запасного возврата).
export function triggerHurt(player, options = {}) {
  const damage = options.damage;
  const cause = options.cause || "entityAttack";
  const damageSource = { cause, damagingEntity: options.damagingEntity };
  const beforeEvent = {
    hurtEntity: player,
    damage,
    damageSource,
    cancel: false,
  };

  if (!options.skipBefore) {
    for (const fn of state.handlers.entityHurtBefore.slice()) fn(beforeEvent);
  }

  let consumed = false;
  let applied = false;

  if (!beforeEvent.cancel) {
    applied = true;
    if (cause === "selfDestruct") {
      player.health.currentValue = 0;
    } else if (cause === "void") {
      player.health.currentValue = Math.max(0, player.health.currentValue - damage);
    } else {
      const held = findVanillaTotem(player);
      const absorb = absorptionFromEffects(player);
      if (held && damage >= player.health.currentValue + absorb) {
        consumeVanillaTotem(player, held);
        player.health.currentValue = 1;
        player.effects.clear();
        player.addEffect("regeneration", 900, { amplifier: 1 });
        player.addEffect("absorption", 100, { amplifier: 1 });
        consumed = true;
        if (!options.skipHealEvent) {
          triggerHeal(player, "TotemOfUndying");
        }
      } else {
        let remaining = damage;
        const abs = absorptionFromEffects(player);
        if (abs > 0) {
          if (remaining <= abs) remaining = 0;
          else remaining -= abs;
        }
        player.health.currentValue = Math.max(0, player.health.currentValue - remaining);
      }
    }
  }

  if (!options.skipAfterEvent) {
    for (const fn of state.handlers.entityHurtAfter.slice()) {
      fn({ hurtEntity: player, damage, damageSource });
    }
  }

  return { canceled: beforeEvent.cancel, consumed, applied, beforeEvent };
}

export function triggerSpawn(player, initialSpawn = true) {
  for (const fn of state.handlers.playerSpawn.slice()) {
    fn({ player, initialSpawn });
  }
}

export function triggerJoin(player) {
  for (const fn of state.handlers.playerJoin.slice()) {
    fn({ playerId: player.id, playerName: player.name });
  }
}

export function triggerLeave(player) {
  for (const fn of state.handlers.playerLeave.slice()) {
    fn({ playerId: player.id, playerName: player.name });
  }
}

export function hasMessage(fragment) {
  return state.messages.some((message) => String(message.text).includes(fragment));
}

export function messageTexts() {
  return state.messages.map((message) => message.text);
}

export function countMessages(fragment) {
  return state.messages.filter((message) => String(message.text).includes(fragment)).length;
}
