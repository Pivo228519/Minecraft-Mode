// ============================================================================
//  ЭВОЛЮЦИЯ МОБОВ 1.0.0 — КОНФИГ
// ----------------------------------------------------------------------------
//  Модуль: @minecraft/server 2.12.0 (стабильный API, без Beta APIs и без
//  экспериментальных настроек мира).
//  После правки пересобери EvolvingMobs.mcaddon: bash build.sh.
// ============================================================================

export const ADDON_VERSION = "1.0.0";
export const API_VERSION = "2.12.0";
export const CHAT_PREFIX = "§2[Эволюция мобов]§r ";

// Хранилище эволюции мира в динамических свойствах мира. Значения сохраняются
// между перезапусками мира.
export const PROGRESS_PROPERTY = "evolving_mobs:progress";
export const LEVEL_PROPERTY = "evolving_mobs:level";
export const LAST_NIGHT_PROPERTY = "evolving_mobs:last_night_day";

// Ранг моба хранится на самом мобе.
export const RANK_PROPERTY = "evolving_mobs:rank";
export const ARMY_PROPERTY = "evolving_mobs:army";

// Предмет «Эволюция»: показывает уровень мира и прогресс в своём описании.
export const ITEM_ID = "evolving_mobs:evolution";

// Порог очков для каждого уровня мира (0..4). Уровень 0 — ванильные мобы.
export const LEVEL_THRESHOLDS = [0, 40, 100, 240, 500];
export const MAX_WORLD_LEVEL = LEVEL_THRESHOLDS.length - 1;

// Как копится эволюция.
export const TICK_INTERVAL = 20; // главный цикл, 20 тиков = 1 секунда
export const TICKS_PER_POINT = 400; // +1 очко за 20 секунд игры
export const POINTS_PER_KILL = 3; // убийство враждебного моба игроком
export const POINTS_PER_NIGHT = 10; // одна ночь в мире
export const SAVE_EVERY_POINTS = 1; // сохраняем после каждого изменения очков

// Сканирование мобов вокруг игроков.
export const SCAN_RADIUS = 24;
export const MAX_PLAYERS_PER_TICK = 8;
export const MAX_MOBS_PER_SCAN = 40;

// Семейства мобов, которые ведёт аддон.
export const ZOMBIE_TYPES = [
  "minecraft:zombie",
  "minecraft:husk",
  "minecraft:drowned",
];
export const SKELETON_TYPES = [
  "minecraft:skeleton",
  "minecraft:stray",
  "minecraft:bogged",
];
export const CREEPER_TYPES = ["minecraft:creeper"];
export const SPIDER_TYPES = ["minecraft:spider", "minecraft:cave_spider"];
export const HANDLED_TYPES = [
  ...ZOMBIE_TYPES,
  ...SKELETON_TYPES,
  ...CREEPER_TYPES,
  ...SPIDER_TYPES,
];

// Деревянные преграды, которые ломает зомби ранга 1 и выше.
export const BREAKABLE_BLOCKS = [
  "minecraft:oak_door",
  "minecraft:spruce_door",
  "minecraft:birch_door",
  "minecraft:jungle_door",
  "minecraft:acacia_door",
  "minecraft:dark_oak_door",
  "minecraft:mangrove_door",
  "minecraft:cherry_door",
  "minecraft:bamboo_door",
  "minecraft:crimson_door",
  "minecraft:warped_door",
  "minecraft:iron_door",
  "minecraft:oak_trapdoor",
  "minecraft:spruce_trapdoor",
  "minecraft:birch_trapdoor",
  "minecraft:jungle_trapdoor",
  "minecraft:acacia_trapdoor",
  "minecraft:dark_oak_trapdoor",
  "minecraft:mangrove_trapdoor",
  "minecraft:cherry_trapdoor",
  "minecraft:bamboo_trapdoor",
  "minecraft:crimson_trapdoor",
  "minecraft:warped_trapdoor",
  "minecraft:oak_fence",
  "minecraft:spruce_fence",
  "minecraft:birch_fence",
  "minecraft:jungle_fence",
  "minecraft:acacia_fence",
  "minecraft:dark_oak_fence",
  "minecraft:mangrove_fence",
  "minecraft:cherry_fence",
  "minecraft:bamboo_fence",
  "minecraft:crimson_fence",
  "minecraft:warped_fence",
  "minecraft:oak_fence_gate",
  "minecraft:spruce_fence_gate",
  "minecraft:birch_fence_gate",
  "minecraft:jungle_fence_gate",
  "minecraft:acacia_fence_gate",
  "minecraft:dark_oak_fence_gate",
  "minecraft:mangrove_fence_gate",
  "minecraft:cherry_fence_gate",
  "minecraft:bamboo_fence_gate",
  "minecraft:crimson_fence_gate",
  "minecraft:warped_fence_gate",
  "minecraft:oak_planks",
  "minecraft:spruce_planks",
  "minecraft:birch_planks",
  "minecraft:jungle_planks",
  "minecraft:acacia_planks",
  "minecraft:dark_oak_planks",
  "minecraft:mangrove_planks",
  "minecraft:cherry_planks",
  "minecraft:bamboo_planks",
  "minecraft:crimson_planks",
  "minecraft:warped_planks",
];

// Зомби: ломает преграды, прыгает на ступеньку, на ранге 3 кладёт блок под
// себя, чтобы перебраться через стену или ров.
export const ZOMBIE_BREAK_COOLDOWN = 20;
export const ZOMBIE_REACH = 1.6; // на сколько блоков вперёд смотрит зомби
export const ZOMBIE_STEP_COOLDOWN = 30;
export const ZOMBIE_BRIDGE_COOLDOWN = 60;
export const ZOMBIE_BRIDGE_LIMIT = 3; // блоков за окно
export const ZOMBIE_BRIDGE_WINDOW = 200;
export const ZOMBIE_BRIDGE_BLOCK = "minecraft:cobblestone";

// Скелеты: держат дистанцию, на ранге 1+ стреляют с упреждением, на ранге 3
// стреляют чаще.
export const SKELETON_KEEP_DISTANCE = 6;
export const SKELETON_RETREAT_COOLDOWN = 20;
export const SKELETON_SHOOT_COOLDOWN = [0, 80, 60, 40];
export const SKELETON_MIN_RANGE = 3;
export const SKELETON_MAX_RANGE = 24;
export const SKELETON_ARROW_SPEED = 2.0;
export const SKELETON_ARROW_GRAVITY = 0.05;
export const SKELETON_ARROW_ID = "minecraft:arrow";

// Криперы: на ранге 2+ быстрее подкрадываются, взрыв подрывает соседних
// криперов с задержкой (цепная реакция).
export const CREEPER_APPROACH_COOLDOWN = 40;
export const CREEPER_CHAIN_RADIUS = 6;
export const CREEPER_CHAIN_MAX_DEPTH = 3;
export const CREEPER_CHAIN_MAX_TARGETS = 3;
export const CREEPER_CHAIN_DELAY = 15;
export const CREEPER_CHAIN_EXPLOSION_RADIUS = 3;

// Пауки: быстрее, прыгают на игрока, на ранге 3 ставят паутину.
export const SPIDER_SPEED_REFRESH_TICKS = 100;
export const SPIDER_SPEED_DURATION = 200;
export const SPIDER_LEAP_COOLDOWN = 60;
export const SPIDER_WEB_COOLDOWN = 120;
export const SPIDER_WEB_RANGE = 8;
export const SPIDER_WEB_BLOCK = "minecraft:web";

// Ночная армия: на максимальном уровне эволюции ночью возле игрока собирается
// группа разных мобов и идёт к игроку одним направлением.
export const ARMY_MIN_LEVEL = 4;
export const ARMY_COOLDOWN = 3600;
export const ARMY_SIZE = 4;
export const ARMY_SPAWN_DISTANCE = 16;
export const ARMY_STEER_INTERVAL = 40;
export const ARMY_MAX_TICKS = 1200;
export const ARMY_TYPES = [
  "minecraft:zombie",
  "minecraft:skeleton",
  "minecraft:spider",
];
export const ARMY_NAME = "§4Армия ночи";

// Имена мобов с рангом. Экран не перегружаем: только имя над мобом, без
// сообщений над хотбаром.
export const RANK_NAMES = {
  "minecraft:zombie": "Зомби",
  "minecraft:husk": "Кадавр",
  "minecraft:drowned": "Утопленник",
  "minecraft:skeleton": "Скелет",
  "minecraft:stray": "Зимогор",
  "minecraft:bogged": "Болотник",
  "minecraft:creeper": "Крипер",
  "minecraft:spider": "Паук",
  "minecraft:cave_spider": "Пещерный паук",
};
export const RANK_NAME_COLORS = ["§7", "§e", "§6", "§c"];
