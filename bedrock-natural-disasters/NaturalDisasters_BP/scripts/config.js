// ============================================================================
//  NATURAL DISASTERS — КОНФИГ
// ----------------------------------------------------------------------------
//  Здесь все настройки аддона. Меняй числа и true/false, сохраняй файл,
//  пересобирай NaturalDisasters.mcaddon (bash build.sh), заново импортируй
//  его в Minecraft и включи паки в настройках мира.
//
//  true  = включено, false = выключено.
//  Время указано в секундах, размеры — в блоках (если не написано другое).
// ============================================================================

// ===== ОБЩИЕ НАСТРОЙКИ =====

// Главный выключатель всего аддона: false — бедствия не происходят вообще.
export const MOD_ENABLED = true;

// Сколько игровых дней ждать до первого бедствия после включения пака.
// 1 игровой день = 20 минут.
export const FIRST_DELAY_DAYS = 1;

// Случайная пауза между бедствиями в игровых днях (от и до, включительно).
export const DAYS_BETWEEN_MIN = 2;
export const DAYS_BETWEEN_MAX = 4;

// Сколько секунд идёт предупреждение перед бедствием (от 3 до 60).
export const WARNING_SECONDS = 15;

// Бедствие не начнётся раньше этого времени суток (0 — рассвет, 1000 — утро).
// Так предупреждение не придёт глубокой ночью, пока все спят.
export const DAY_START_TICK = 1000;

// Префикс сообщений в чате.
export const CHAT_PREFIX = "§8[§cБедствие§8]§r ";

// ===== ТОРНАДО =====
// Движущийся смерч: рвёт листву, траву, дерево, песок и снег,
// засасывает, подбрасывает и бьёт игрока и мобов.

export const TORNADO_ENABLED = true;        // включить торнадо
export const TORNADO_WEIGHT = 4;            // шанс выбора (чем больше, тем чаще)
export const TORNADO_DURATION_SECONDS = 90; // сколько живёт торнадо
export const TORNADO_START_DISTANCE = 35;   // на каком расстоянии появляется от игрока
export const TORNADO_SPEED = 0.14;          // скорость движения воронки (блоков за тик)
export const TORNADO_TURN_SPEED = 0.03;     // скорость поворота (радиан за тик)
export const TORNADO_CHASE = 0.5;           // 0..1 — насколько торнадо тянется к игроку
export const TORNADO_RADIUS = 6;            // радиус воронки (где ломаются блоки)
export const TORNADO_HEIGHT = 14;           // высота воронки над землёй
export const TORNADO_BLOCKS_PER_TICK = 6;   // сколько блоков ломает за тик (меньше = легче телефону)
export const TORNADO_PULL_RADIUS = 11;      // с какого расстояния засасывает
export const TORNADO_PULL_STRENGTH = 0.07;  // сила притяжения к центру (за тик)
export const TORNADO_LIFT_STRENGTH = 0.06;  // сила подъёма вверх (за тик)
export const TORNADO_DAMAGE = 2;            // урон (2 = 1 сердце)
export const TORNADO_DAMAGE_INTERVAL_TICKS = 20; // как часто бить уроном (20 тиков = 1 сек)
export const TORNADO_SLOW_FALLING = true;   // давать медленное падение, чтобы не разбиться насмерть

// ===== АНОМАЛЬНЫЙ ЦИКЛОН / УРАГАН =====
// Сильный ветер толкает игрока и мобов, срывает листву и траву,
// тёмное небо, ливень и молнии.

export const CYCLONE_ENABLED = true;              // включить циклон
export const CYCLONE_WEIGHT = 3;                  // шанс выбора
export const CYCLONE_DURATION_SECONDS = 150;      // сколько длится циклон
export const CYCLONE_WIND_RADIUS = 40;            // радиус, где ветер толкает существ
export const CYCLONE_WIND_STRENGTH = 0.05;        // сила обычного ветра (за каждые 2 тика)
export const CYCLONE_GUST_STRENGTH = 0.11;        // сила порыва ветра (за каждые 2 тика)
export const CYCLONE_GUST_INTERVAL_SECONDS = 8;   // как часто бывают порывы
export const CYCLONE_LEAVES_PER_SECOND = 10;      // сколько листвы/травы срывает в секунду рядом с игроком
export const CYCLONE_LEAVES_RADIUS = 14;          // радиус, где срывает листву и траву
export const CYCLONE_LIGHTNING_INTERVAL_MIN_SECONDS = 4; // молнии: пауза от
export const CYCLONE_LIGHTNING_INTERVAL_MAX_SECONDS = 9; // молнии: пауза до
export const CYCLONE_LIGHTNING_RADIUS_MIN = 8;    // молния бьёт от игрока не ближе
export const CYCLONE_LIGHTNING_RADIUS_MAX = 32;   // и не дальше

// ===== СИЛЬНЫЙ ЛИВЕНЬ С ГРОЗАМИ =====
// Долгая гроза: тёмное небо, ливень и частые молнии рядом с игроком.
// Потопов нет.

export const THUNDERSTORM_ENABLED = true;         // включить грозу
export const THUNDERSTORM_WEIGHT = 3;             // шанс выбора
export const THUNDERSTORM_DURATION_SECONDS = 180; // сколько длится гроза
export const THUNDERSTORM_LIGHTNING_INTERVAL_MIN_SECONDS = 2; // молнии: пауза от
export const THUNDERSTORM_LIGHTNING_INTERVAL_MAX_SECONDS = 5; // молнии: пауза до
export const THUNDERSTORM_LIGHTNING_RADIUS_MIN = 6;  // молния бьёт от игрока не ближе
export const THUNDERSTORM_LIGHTNING_RADIUS_MAX = 28; // и не дальше

// ===== МЕТЕОРИТНЫЙ ДОЖДЬ (бонус) =====
// С неба падают пылающие метеориты и взрываются рядом с игроком.

export const METEOR_ENABLED = true;           // включить метеориты
export const METEOR_WEIGHT = 2;               // шанс выбора
export const METEOR_DURATION_SECONDS = 70;    // сколько длится метеоритный дождь
export const METEOR_INTERVAL_SECONDS = 6;     // пауза между метеоритами
export const METEOR_RADIUS_MIN = 8;           // метеорит падает от игрока не ближе
export const METEOR_RADIUS_MAX = 26;          // и не дальше
export const METEOR_FALL_TICKS = 30;          // время падения (20 тиков = 1 сек)
export const METEOR_EXPLOSION_RADIUS = 3;     // радиус взрыва
export const METEOR_BREAK_BLOCKS = true;      // взрыв ломает блоки
export const METEOR_FIRE = true;              // взрыв поджигает блоки

// ===== ЗЕМЛЕТРЯСЕНИЕ (бонус) =====
// Земля дрожит: гул, трещины в земле, существ шатает.

export const EARTHQUAKE_ENABLED = true;             // включить землетрясение
export const EARTHQUAKE_WEIGHT = 2;                 // шанс выбора
export const EARTHQUAKE_DURATION_SECONDS = 30;      // сколько длится землетрясение
export const EARTHQUAKE_RADIUS = 24;                // радиус трещин вокруг игрока
export const EARTHQUAKE_BREAKS_PER_SECOND = 4;      // сколько блоков земли трескается в секунду
export const EARTHQUAKE_SHOVE = 0.28;               // сила толчка существ
