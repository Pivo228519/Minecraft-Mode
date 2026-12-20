// Заглушка @minecraft/server 1.17.0 для тестов логики без Minecraft.

import { ui } from "./server-ui.mjs";

export const state = {
  tick: 0,
  players: [],
  messages: [],
  spawned: [],
  explosions: [],
  commands: [],
  tickingCommands: [],
  tickingChunks: new Set(),
  loadedChunks: new Set(),
  chunkRule: null, // null = все чанки загружены; функция(key) => boolean
  allowTickingArea: true,
  tickingAreaLoads: true,
  unloadAfterSpawns: 0,
  customItemAvailable: true,
  sounds: [],
  titles: [],
  particles: [],
  timeouts: [],
  immediates: [],
  intervals: [],
  nextTimerId: 1,
  handlers: {
    playerSpawn: [],
    playerLeave: [],
    itemUse: [],
    itemUseOn: [],
    scriptEvent: [],
  },
};

function isChunkLoadedKey(key) {
  if (state.chunkRule) {
    return state.chunkRule(key) || state.tickingChunks.has(key);
  }
  return true;
}

function chunkKeyOfBlock(x, z) {
  return Math.floor(x / 16) + "," + Math.floor(z / 16);
}

function tickingAreaAdd(command) {
  // tickingarea add circle <x> <y> <z> <radius> <name>
  const parts = String(command).split(/\s+/);
  const x = Math.floor(Number(parts[3]));
  const z = Math.floor(Number(parts[5]));
  const radius = Number(parts[6]);
  if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(radius)) return;
  const cx = Math.floor(x / 16);
  const cz = Math.floor(z / 16);
  const r = Math.max(0, Math.min(4, radius));
  for (let dx = -r; dx <= r; dx++) {
    for (let dz = -r; dz <= r; dz++) {
      state.tickingChunks.add(cx + dx + "," + (cz + dz));
    }
  }
}

class Dimension {
  constructor(id) {
    this.id = id;
    this.sounds = [];
  }

  getBlock(location) {
    const key = chunkKeyOfBlock(location.x, location.z);
    if (!isChunkLoadedKey(key)) return undefined;
    return { typeId: "minecraft:stone", location: { ...location }, dimension: this };
  }

  spawnEntity(typeId, location) {
    const key = chunkKeyOfBlock(location.x, location.z);
    if (!isChunkLoadedKey(key)) throw new Error("LocationInUnloadedChunkError: chunk is not loaded");
    const entity = { typeId, location: { ...location }, dimension: this, tick: state.tick, valid: true };
    state.spawned.push(entity);
    if (state.unloadAfterSpawns > 0 && state.spawned.length >= state.unloadAfterSpawns) {
      state.unloadAfterSpawns = 0;
      state.loadedChunks.clear();
      state.tickingChunks.clear();
    }
    return entity;
  }

  createExplosion(location, radius, options) {
    const key = chunkKeyOfBlock(location.x, location.z);
    if (!isChunkLoadedKey(key)) throw new Error("LocationInUnloadedChunkError: chunk is not loaded");
    state.explosions.push({
      location: { ...location },
      radius,
      options: { ...(options || {}) },
      tick: state.tick,
    });
    return true;
  }

  runCommand(command) {
    const text = String(command);
    state.commands.push(text);
    if (text.startsWith("tickingarea remove")) {
      state.tickingChunks.clear();
      return { successCount: 1 };
    }
    if (text.startsWith("tickingarea add")) {
      if (!state.allowTickingArea) throw new Error("CommandError: cheats are disabled");
      state.tickingCommands.push(text);
      if (state.tickingAreaLoads) tickingAreaAdd(text);
      return { successCount: 1 };
    }
    throw new Error("CommandError: unknown command " + text);
  }

  playSound(id, location, options) {
    this.sounds.push({ id, location: { ...location }, options: { ...(options || {}) }, tick: state.tick });
    state.sounds.push({ id, location: { ...location }, options: { ...(options || {}) }, tick: state.tick });
  }

  spawnParticle(id, location) {
    state.particles.push({ id, location: { ...location }, tick: state.tick });
  }
}

state.overworld = new Dimension("minecraft:overworld");
state.nether = new Dimension("minecraft:nether");

class Container {
  constructor(size = 27) {
    this.size = size;
    this.slots = new Array(size).fill(undefined);
  }
  getItem(slot) {
    return this.slots[slot];
  }
  setItem(slot, stack) {
    this.slots[slot] = stack;
  }
  addItem(stack) {
    const index = this.slots.findIndex((slot) => slot === undefined);
    if (index < 0) return stack;
    this.slots[index] = stack;
    return undefined;
  }
  countType(typeId) {
    return this.slots.filter((slot) => slot && slot.typeId === typeId).length;
  }
}

export class ItemStack {
  constructor(typeId, amount = 1) {
    if (typeId === "oc:orbital_remote" && !state.customItemAvailable) {
      throw new Error("Unknown item oc:orbital_remote");
    }
    this.typeId = typeId;
    this.amount = amount;
    this.nameTag = undefined;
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

function createPlayer(id, location = { x: 0, y: 64, z: 0 }, dimension = state.overworld) {
  const container = new Container(27);
  const player = {
    id,
    typeId: "minecraft:player",
    location: { ...location },
    dimension,
    container,
    valid: true,
    messages: [],
    titles: [],
    sounds: [],
    isValid() {
      return this.valid;
    },
    sendMessage(text) {
      if (!this.valid) throw new Error("player is invalid");
      this.messages.push({ text, tick: state.tick });
      state.messages.push({ text, tick: state.tick, target: id });
    },
    getComponent(name) {
      if (name === "minecraft:inventory" && this.valid) return { container: this.container };
      return undefined;
    },
    onScreenDisplay: {
      setTitle(text, options) {
        player.titles.push({ text, options: { ...(options || {}) }, tick: state.tick });
        state.titles.push({ text, player: id, options: { ...(options || {}) }, tick: state.tick });
      },
      setActionBar(text) {
        player.actionBars = player.actionBars || [];
        player.actionBars.push(text);
      },
    },
    playSound(id, options) {
      if (!this.valid) return;
      this.sounds.push({ id, options: { ...(options || {}) }, tick: state.tick });
      state.sounds.push({ id, player: id, options: { ...(options || {}) }, tick: state.tick });
    },
  };
  return player;
}

export function addPlayer(id, location, dimension) {
  const player = createPlayer(id, location, dimension);
  state.players.push(player);
  return player;
}

export const world = {
  sendMessage(text) {
    state.messages.push({ text, tick: state.tick });
  },
  getAllPlayers() {
    return state.players.slice();
  },
  getDimension(id) {
    if (id === "minecraft:overworld" || id === "overworld") return state.overworld;
    if (id === "minecraft:nether" || id === "nether") return state.nether;
    throw new Error("Unknown dimension " + id);
  },
  afterEvents: {
    playerSpawn: {
      subscribe(fn) {
        state.handlers.playerSpawn.push(fn);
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
    itemUseOn: {
      subscribe(fn) {
        state.handlers.itemUseOn.push(fn);
      },
    },
  },
};

export const system = {
  afterEvents: {
    scriptEventReceive: {
      subscribe(fn) {
        state.handlers.scriptEvent.push(fn);
      },
    },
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
    state.intervals.push({ id, callback, ticks: Math.max(1, ticks || 1), nextDue: state.tick + Math.max(1, ticks || 1) });
    return id;
  },
  clearRunInterval(id) {
    state.intervals = state.intervals.filter((interval) => interval.id !== id);
  },
};

// Прокручивает игровое время: таймеры, главный интервал и system.run.
export function advance(ticks) {
  for (let i = 0; i < ticks; i++) {
    state.tick++;

    const dueTimeouts = state.timeouts.filter((timeout) => timeout.due <= state.tick);
    state.timeouts = state.timeouts.filter((timeout) => timeout.due > state.tick);
    dueTimeouts.sort((a, b) => a.due - b.due || a.id - b.id);
    for (const timeout of dueTimeouts) timeout.callback();

    for (const interval of state.intervals.slice()) {
      if (state.tick >= interval.nextDue) {
        interval.nextDue += interval.ticks;
        interval.callback();
      }
    }

    // system.run: выполняется в следующем тике, не больше 1000 задач за тик.
    let guard = 0;
    while (state.immediates.length > 0 && guard < 1000) {
      guard++;
      const immediate = state.immediates.shift();
      immediate.callback();
    }
  }
}

export function settle() {
  return new Promise((resolve) => setImmediate(resolve));
}

export function triggerSpawn(player, initialSpawn = true) {
  for (const handler of state.handlers.playerSpawn) {
    handler({ player, initialSpawn });
  }
}

export function triggerLeave(player) {
  player.valid = false;
  const index = state.players.indexOf(player);
  if (index >= 0) state.players.splice(index, 1);
  for (const handler of state.handlers.playerLeave) {
    handler({ playerId: player.id });
  }
}

export function triggerItemUse(player, itemStack, onBlock = false) {
  const list = onBlock ? state.handlers.itemUseOn : state.handlers.itemUse;
  for (const handler of list) {
    handler({ source: player, itemStack });
  }
}

export function triggerScriptEvent(message, player, id = "oc") {
  for (const handler of state.handlers.scriptEvent) {
    handler({ id, message, sourceEntity: player });
  }
}

export function resetWorld() {
  state.players = [];
  state.messages = [];
  state.spawned = [];
  state.explosions = [];
  state.commands = [];
  state.tickingCommands = [];
  state.tickingChunks = new Set();
  state.loadedChunks = new Set();
  state.chunkRule = null;
  state.allowTickingArea = true;
  state.tickingAreaLoads = true;
  state.unloadAfterSpawns = 0;
  state.customItemAvailable = true;
  state.sounds = [];
  state.titles = [];
  state.particles = [];
  state.timeouts = [];
  state.immediates = [];
  state.overworld.sounds = [];
  state.overworld.spawned = [];
  state.overworld.explosions = [];
  ui.queue.length = 0;
  ui.forms.length = 0;
}

export function messageTexts() {
  return state.messages.map((message) => message.text);
}

export function hasMessage(fragment) {
  return state.messages.some((message) => String(message.text).includes(fragment));
}

