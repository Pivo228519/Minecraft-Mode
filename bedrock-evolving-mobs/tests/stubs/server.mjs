// Заглушка @minecraft/server 2.12.0 для тестов «Эволюции мобов».
// Проверяет только то, что нужно аддону: мир, время, динамические свойства,
// мобов, блоки, взрывы и события.

export const state = {
  tick: 0,
  players: [],
  entities: [],
  messages: [],
  worldProps: new Map(),
  blocks: new Map(), // "x,y,z" -> typeId
  blockEdits: [],
  spawned: [],
  explosions: [],
  sounds: [],
  intervals: [],
  timeouts: [],
  immediates: [],
  nextTimerId: 1,
  nextEntityId: 1,
  timeOfDay: 1000,
  day: 1,
  handlers: {
    playerSpawn: [],
    playerJoin: [],
    playerLeave: [],
    entityDie: [],
    itemUse: [],
    scriptEvent: [],
  },
};

function blockKey(location) {
  return (
    Math.floor(location.x) + "," + Math.floor(location.y) + "," + Math.floor(location.z)
  );
}

class Block {
  constructor(location, dimension) {
    this.location = { ...location };
    this.dimension = dimension;
  }
  get typeId() {
    return state.blocks.get(blockKey(this.location)) || "minecraft:air";
  }
  get isAir() {
    const id = this.typeId;
    return id === "minecraft:air" || id === "minecraft:cave_air";
  }
  get isLiquid() {
    const id = this.typeId;
    return id.includes("water") || id.includes("lava");
  }
  setType(typeId) {
    state.blocks.set(blockKey(this.location), typeId);
    state.blockEdits.push({ location: { ...this.location }, typeId });
  }
}

class Dimension {
  constructor(id) {
    this.id = id;
  }
  getEntities(query = {}) {
    const max = typeof query.maxDistance === "number" ? query.maxDistance : Infinity;
    const types = Array.isArray(query.types) ? query.types : undefined;
    return state.entities.filter((entity) => {
      if (!entity || entity.valid === false) return false;
      if (entity.dimension !== this) return false;
      if (types && !types.includes(entity.typeId)) return false;
      if (query.location) {
        const dx = entity.location.x - query.location.x;
        const dy = entity.location.y - query.location.y;
        const dz = entity.location.z - query.location.z;
        if (Math.sqrt(dx * dx + dy * dy + dz * dz) > max) return false;
      }
      return true;
    });
  }
  getBlock(location) {
    return new Block(location, this);
  }
  spawnEntity(typeId, location) {
    const entity = new Mob(typeId, location, this);
    state.entities.push(entity);
    state.spawned.push(entity);
    return entity;
  }
  createExplosion(location, radius, options) {
    state.explosions.push({
      location: { ...location },
      radius,
      options: { ...(options || {}) },
      tick: state.tick,
    });
    return true;
  }
  playSound(id, location, options) {
    state.sounds.push({ id, location: { ...location }, options: { ...(options || {}) }, tick: state.tick });
  }
  spawnParticle(id, location) {
    state.sounds.push({ id, location: { ...location }, particle: true, tick: state.tick });
  }
}

state.overworld = new Dimension("minecraft:overworld");
state.nether = new Dimension("minecraft:nether");
state.end = new Dimension("minecraft:the_end");

export class Mob {
  constructor(typeId, location = { x: 0, y: 64, z: 0 }, dimension = state.overworld) {
    this.id = "mob" + state.nextEntityId++;
    this.typeId = typeId;
    this.location = { ...location };
    this.dimension = dimension;
    this.valid = true;
    this.nameTag = undefined;
    this.dynamic = new Map();
    this.velocity = { x: 0, y: 0, z: 0 };
    this.impulses = [];
    this.knockbacks = [];
    this.damages = [];
    this.effects = [];
  }
  isValid() {
    return this.valid;
  }
  getComponent(name) {
    if (name === "minecraft:health") return { currentValue: 20, effectiveMax: 20 };
    if (name === "minecraft:movement") return { currentValue: 0.25 };
    return undefined;
  }
  getVelocity() {
    return { ...this.velocity };
  }
  getRotation() {
    return { x: 0, y: 0 };
  }
  applyImpulse(vector) {
    this.impulses.push({ ...vector });
  }
  applyKnockback(horizontalForce, verticalStrength) {
    this.knockbacks.push({
      horizontalForce: { ...horizontalForce },
      verticalStrength,
    });
  }
  applyDamage(amount, options) {
    this.damages.push({ amount, options: { ...(options || {}) } });
  }
  addEffect(typeId, ticks, options) {
    this.effects.push({ typeId, ticks, options: { ...(options || {}) } });
  }
  getDynamicProperty(key) {
    return this.dynamic.get(key);
  }
  setDynamicProperty(key, value) {
    this.dynamic.set(key, value);
  }
  kill() {
    this.valid = false;
    state.entities = state.entities.filter((entity) => entity !== this);
  }
  remove() {
    this.kill();
  }
  teleport(location) {
    this.location = { ...location };
  }
}

export class Container {
  constructor(size = 36) {
    this.size = size;
    this.slots = new Array(size).fill(undefined);
  }
  getItem(slot) {
    return this.slots[slot];
  }
  setItem(slot, stack) {
    this.slots[slot] = stack;
  }
}

export class ItemStack {
  constructor(typeId, amount = 1) {
    this.typeId = typeId;
    this.amount = amount;
    this.lore = [];
    this.dynamic = new Map();
  }
  setLore(lines) {
    this.lore = Array.isArray(lines) ? lines.slice() : [];
  }
  getLore() {
    return this.lore.slice();
  }
  setDynamicProperty(key, value) {
    this.dynamic.set(key, value);
  }
  getDynamicProperty(key) {
    return this.dynamic.get(key);
  }
}

function createPlayer(id, location, dimension) {
  const container = new Container(36);
  const player = {
    id,
    typeId: "minecraft:player",
    location: { ...location },
    dimension: dimension || state.overworld,
    container,
    selectedSlotIndex: 0,
    messages: [],
    valid: true,
    velocity: { x: 0, y: 0, z: 0 },
    isValid() {
      return this.valid;
    },
    getComponent(name) {
      if (name === "minecraft:inventory") return { container };
      return undefined;
    },
    getVelocity() {
      return { ...this.velocity };
    },
    sendMessage(text) {
      this.messages.push(text);
      state.messages.push({ text, tick: state.tick, target: id });
    },
    playSound(id, options) {
      state.sounds.push({ id, options: { ...(options || {}) }, player: id, tick: state.tick });
    },
  };
  return player;
}

export const world = {
  sendMessage(text) {
    state.messages.push({ text, tick: state.tick });
  },
  getAllPlayers() {
    return state.players.filter((player) => player.valid);
  },
  getDimension(id) {
    if (id === "overworld" || id === "minecraft:overworld") return state.overworld;
    if (id === "nether" || id === "minecraft:nether") return state.nether;
    if (id === "the_end" || id === "minecraft:the_end") return state.end;
    throw new Error("Unknown dimension " + id);
  },
  getDynamicProperty(key) {
    return state.worldProps.get(key);
  },
  setDynamicProperty(key, value) {
    if (value === undefined) state.worldProps.delete(key);
    else state.worldProps.set(key, value);
  },
  getTimeOfDay() {
    return state.timeOfDay;
  },
  getDay() {
    return state.day;
  },
  afterEvents: {
    entityDie: {
      subscribe(fn) {
        state.handlers.entityDie.push(fn);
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
    itemUse: {
      subscribe(fn) {
        state.handlers.itemUse.push(fn);
      },
    },
  },
};

export const system = {
  get currentTick() {
    return state.tick;
  },
  run(callback) {
    state.immediates.push({ callback });
  },
  runTimeout(callback, ticks) {
    const id = state.nextTimerId++;
    state.timeouts.push({ id, callback, due: state.tick + Math.max(0, ticks || 0) });
    return id;
  },
  clearRunTimeout(id) {
    state.timeouts = state.timeouts.filter((timeout) => timeout.id !== id);
  },
  runInterval(callback, ticks) {
    const id = state.nextTimerId++;
    const period = Math.max(1, ticks || 1);
    state.intervals.push({ id, callback, ticks: period, nextDue: state.tick + period });
    return id;
  },
  clearRunInterval(id) {
    state.intervals = state.intervals.filter((interval) => interval.id !== id);
  },
  afterEvents: {
    scriptEventReceive: {
      subscribe(fn) {
        state.handlers.scriptEvent.push(fn);
      },
    },
  },
};

// Прокрутка игрового времени: главный интервал, таймеры и system.run.
export function advance(ticks) {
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
      const immediate = state.immediates.shift();
      immediate.callback();
    }
  }
}

export function addPlayer(id, location = { x: 0, y: 64, z: 0 }, dimension) {
  const player = createPlayer(id, location, dimension);
  state.players.push(player);
  return player;
}

export function addMob(typeId, location, dimension) {
  const mob = new Mob(typeId, location, dimension || state.overworld);
  state.entities.push(mob);
  return mob;
}

export function setBlock(location, typeId) {
  state.blocks.set(blockKey(location), typeId);
}

export function blockType(location) {
  return state.blocks.get(blockKey(location)) || "minecraft:air";
}

export function triggerSpawn(player, initialSpawn = true) {
  for (const handler of state.handlers.playerSpawn) handler({ player, initialSpawn });
}

export function triggerJoin(player) {
  for (const handler of state.handlers.playerJoin) handler({ playerId: player.id });
}

export function triggerLeave(player) {
  player.valid = false;
  state.players = state.players.filter((entry) => entry !== player);
  for (const handler of state.handlers.playerLeave) handler({ playerId: player.id });
}

export function triggerEntityDie(deadEntity, cause, killer) {
  deadEntity.valid = false;
  state.entities = state.entities.filter((entity) => entity !== deadEntity);
  for (const handler of state.handlers.entityDie) {
    handler({
      deadEntity,
      damageSource: cause ? { cause, damagingEntity: killer } : undefined,
    });
  }
}

export function triggerItemUse(player, itemStack) {
  for (const handler of state.handlers.itemUse) handler({ source: player, itemStack });
}

export function triggerScriptEvent(id, message = "", sourceEntity) {
  for (const handler of state.handlers.scriptEvent) {
    handler({ id, message, sourceEntity });
  }
}

// Сброс данных мира между тестами. Подписки и главный интервал остаются.
export function resetWorld() {
  state.players = [];
  state.entities = [];
  state.messages = [];
  state.blocks = new Map();
  state.blockEdits = [];
  state.spawned = [];
  state.explosions = [];
  state.sounds = [];
  state.timeouts = [];
  state.immediates = [];
  state.timeOfDay = 1000;
  state.day = 1;
}

export function messageTexts() {
  return state.messages.map((message) => message.text);
}

export function hasMessage(fragment) {
  return state.messages.some((message) => String(message.text).includes(fragment));
}

export function countMessages(fragment) {
  return state.messages.filter((message) => String(message.text).includes(fragment)).length;
}
