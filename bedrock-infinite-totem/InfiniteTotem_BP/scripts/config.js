// ============================================================================
//  INFINITE TOTEM 1.4.0 — КОНФИГ
// ----------------------------------------------------------------------------
//  Модуль: @minecraft/server 2.12.0 (стабильный API, без экспериментов).
//  После правки пересобери InfiniteTotem.mcaddon: bash build.sh.
// ============================================================================

export const ADDON_VERSION = "1.4.0";
export const API_VERSION = "2.12.0";
export const CHAT_PREFIX = "§d[Бесконечный тотем]§r ";

// Ванильный тотем бессмертия и новый предмет аддона.
export const VANILLA_TOTEM_ID = "minecraft:totem_of_undying";
export const CUSTOM_TOTEM_ID = "infinite_totem:infinite_totem";

// Здоровье, которое ставится после каждого срабатывания тотема.
// При здоровье 1 любой следующий удар считается смертельным и снова
// отменяется: перезарядки нет.
export const SAFE_HEALTH = 1;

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
