// ============================================================================
//  INFINITE TOTEM 1.6.0 — КОНФИГ
// ----------------------------------------------------------------------------
//  Модуль: @minecraft/server 2.12.0 (стабильный API, без экспериментов).
//  После правки пересобери InfiniteTotem.mcaddon: bash build.sh.
// ============================================================================

export const ADDON_VERSION = "1.6.0";
export const API_VERSION = "2.12.0";
export const CHAT_PREFIX = "§d[Бесконечный тотем]§r ";

// Ванильный тотем бессмертия и новый предмет аддона.
export const VANILLA_TOTEM_ID = "minecraft:totem_of_undying";
export const CUSTOM_TOTEM_ID = "infinite_totem:infinite_totem";

// Здоровье, которое ставится после каждого срабатывания тотема.
// При здоровье 1 любой следующий удар считается смертельным и снова
// отменяется: перезарядки нет.
export const SAFE_HEALTH = 1;

// Счётчик спасений: число хранится на самом предмете (динамическое свойство
// предмета; предмет не стакается, поэтому свойство можно хранить). Строка
// lore показывает число в подсказке предмета.
export const SAVE_COUNT_PROPERTY = "infinite_totem:saves";
export const SAVE_FALLBACK_PROPERTY_PREFIX = "infinite_totem:saves_player_";
export const SAVE_LORE_PREFIX = "Спасений: ";

// Волна при срабатывании тотема: все сущности (кроме владельца тотема) в
// радиусе 5 блоков получают 10 единиц урона (5 сердец) и отбрасываются от
// игрока наружу.
export const WAVE_RADIUS = 5;
export const WAVE_DAMAGE = 10;
export const WAVE_STRENGTH = 1.5; // горизонтальная сила отброса (VectorXZ)
export const WAVE_VERTICAL_STRENGTH = 0.5; // вертикальная сила отброса
export const WAVE_SOUND = "random.explode";
export const WAVE_SOUND_VOLUME = 0.8;
export const WAVE_SOUND_PITCH = 1.4;
export const WAVE_PARTICLE = "minecraft:totem_particle";
export const WAVE_PARTICLE_COUNT = 24;
// Сколько тиков урон волны считается «волновым»: такой урон не запускает
// новую волну, поэтому два игрока рядом не бьют друг друга бесконечно.
export const WAVE_MARK_TICKS = 2;

// Эффекты тотема бессмертия в Bedrock (длительность в тиках, 20 тиков = 1 сек).
export const REGENERATION_EFFECT = "regeneration";
export const REGENERATION_TICKS = 900; // 45 секунд
export const REGENERATION_AMPLIFIER = 1; // уровень II

export const ABSORPTION_EFFECT = "absorption";
export const ABSORPTION_TICKS = 100; // 5 секунд
export const ABSORPTION_AMPLIFIER = 1; // уровень II

export const FIRE_RESISTANCE_EFFECT = "fire_resistance";
export const FIRE_RESISTANCE_TICKS = 800; // 40 секунд
export const FIRE_RESISTANCE_AMPLIFIER = 0; // уровень I

// Запасная высота, если в колонне X/Z не нашлось твёрдого блока.
export const FALLBACK_SURFACE_Y = 64;

// Звук и частицы срабатывания тотема (если недоступны — просто пропускаются).
export const TOTEM_SOUND = "random.totem";
export const TOTEM_SOUND_VOLUME = 1.0;
export const TOTEM_SOUND_PITCH = 1.0;
export const TOTEM_PARTICLE = "minecraft:totem_particle";
