// ============================================================================
//  ORBITAL CANNON 1.0.0 — КОНФИГ
// ----------------------------------------------------------------------------
//  Все числа собраны здесь. После правки пересобери OrbitalCannon.mcaddon:
//  bash build.sh (в папке bedrock-orbital-cannon).
// ============================================================================

export const ADDON_VERSION = "1.2.0";
export const CHAT_PREFIX = "§b[Орбитальная пушка]§r ";
export const OVERWORLD_ID = "minecraft:overworld";

// ===== ПРЕДМЕТ =====
export const ITEM_ID = "oc:orbital_remote";
export const FALLBACK_ITEM_ID = "minecraft:clock";
export const ITEM_MARK = "oc:remote";
export const FALLBACK_NAME = "§bПульт орбитальной пушки";
export const ITEM_LORE = [
  "§7Нажми, чтобы открыть меню пушки",
  "§7Координаты X Y Z и режим обстрела",
];

// ===== РЕЖИМЫ =====
export const MODES = [
  {
    id: "volley",
    name: "Залп",
    short: "1000 зажжённых ТНТ в одной точке.",
    label: "Залп (1000 ТНТ в точке)",
    aliases: ["volley", "залп", "залпом"],
  },
  {
    id: "super",
    name: "Сверхмощный",
    short: "Один огромный взрыв и воронка.",
    label: "Сверхмощный взрыв",
    aliases: ["super", "сверхмощный", "мощный", "сверхмощно"],
  },
  {
    id: "carpet",
    name: "Ковёр",
    short: "2000 зажжённых ТНТ по кругу радиусом 32 блока.",
    label: "Ковёр (2000 ТНТ по кругу)",
    aliases: ["carpet", "ковёр", "ковер", "ковром"],
  },
];

// ===== ГРАНИЦЫ МИРА =====
export const MAX_HORIZONTAL = 29999999;
export const MIN_Y = -64;
export const MAX_Y = 320;
export const MAX_SPAWN_Y = 318.5;

// ===== «ЗАЛП» И «КОВЁР» =====
// 1000 ТНТ за 5 тиков: по 200 штук за тик (0,25 секунды).
// Меньше сущностей в одном тике — телефон не зависает.
export const VOLLEY_COUNT = 1000;
export const CARPET_COUNT = 2000;
export const BATCH_SIZE = 200;

// «Ковёр»: радиус 32 блока (в пределах 30–50), площадь ~3217 блоков.
// ТНТ появляются на 28 блоков выше цели и падают вниз.
export const CARPET_RADIUS = 32;
export const CARPET_DROP_HEIGHT = 28;

// ===== «СВЕРХМОЩНЫЙ» =====
// Один ТНТ + цепочка скриптовых взрывов по площади, по одному за тик.
// Взрывы разнесены по кругу, чтобы каждый ломал свежие блоки и взрыв
// не «съедал» сам себя. Радиус каждого взрыва больше, чем у обычного ТНТ.
// Объём взрыва растёт как радиус в кубе: (24 / 4)^3 = 216 обычных ТНТ
// на один взрыв. 48 * 216 = 10368 обычных ТНТ по силе разрушения —
// это самый сильный и зрелищный режим из трёх.
export const SUPER_TNT_EQUIVALENT = 10368;
export const TNT_POWER = 4;
export const SUPER_EXPLOSIONS = 48;
export const SUPER_EXPLOSION_RADIUS = 24;
export const SUPER_CRATER_RADIUS = 20;
export const SUPER_START_DELAY_TICKS = 5;
export const SUPER_INTERVAL_TICKS = 1;

// ===== ПЕРЕЗАРЯДКА И ЧАНКИ =====
export const COOLDOWN_SECONDS = 30;
export const PRELOAD_WAIT_TICKS = 10;
export const PRELOAD_ATTEMPTS = 3;
export const TICKING_AREA_RADIUS_CHUNKS = 2;
export const TICKING_AREA_NAME = "oc_shot";
export const CLEANUP_TICKS = 180;
export const ABORT_CLEANUP_TICKS = 100;

// ===== ЗВУКИ =====
export const SHOT_SOUND = "random.explode";
export const SHOT_SOUND_VOLUME = 4.0;
export const SHOT_SOUND_PITCH = 0.55;
