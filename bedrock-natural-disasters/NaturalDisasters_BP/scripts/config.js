// ============================================================================
//  NATURAL DISASTERS — КОНФИГ
// ----------------------------------------------------------------------------
//  Здесь все настройки аддона. Меняй числа и true/false, сохраняй файл,
//  пересобирай NaturalDisasters.mcaddon (bash build.sh), заново импортируй
//  его в Minecraft и включи паки в настройках мира.
//
//  ВАЖНО: включение/выключение аддона и каждого бедствия можно менять прямо
//  в игре — через пульт бедствий (меню по нажатию на предмет) или команды
//  /scriptevent nd ... Такие переключатели сохраняются в мире и важнее
//  значений true/false из этого файла. Значения из файла — это настройки
//  по умолчанию (для нового мира или после «Сбросить настройки»).
//
//  true  = включено, false = выключено.
//  Время указано в секундах, размеры — в блоках (если не написано другое).
// ============================================================================

// ===== ОБЩИЕ НАСТРОЙКИ =====

// Главный выключатель всего аддона: false — бедствия не происходят вообще.
// Его можно переключить в игре (меню пульта или /scriptevent nd on | off).
export const MOD_ENABLED = true;

// Сколько минут ждать до первого автоматического бедствия после того, как
// игрок впервые зашёл в мир. 0 — сразу. (1 игровой день = 20 минут.)
// Раньше здесь было 1 игровой день = 20 минут, из-за этого казалось,
// что аддон не работает. Теперь первое бедствие приходит через 2 минуты.
export const FIRST_DELAY_MINUTES = 2;

// Случайная пауза между автоматическими бедствиями в игровых днях
// (от и до, включительно). 1 игровой день = 20 минут.
export const DAYS_BETWEEN_MIN = 1;
export const DAYS_BETWEEN_MAX = 3;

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
export const TORNADO_SPEED = 0.35;          // скорость движения воронки (блоков за тик) — быстрее, чем идёт игрок, но без преследования
export const TORNADO_TURN_SPEED = 0.03;     // скорость поворота (радиан за тик)
export const TORNADO_CHASE = 0.0;           // торнадо не преследует игрока
export const TORNADO_RADIUS = 7;            // радиус воронки (где ломаются блоки)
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
export const CYCLONE_DURATION_SECONDS = 300;      // сколько длится циклон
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

// Аномальный циклон 2.0: преследование игрока и вложенные торнадо.
export const CYCLONE_MOVE_SPEED = 0.18;           // скорость смещения эпицентра циклона (блоков за тик)
export const CYCLONE_TORNADO_COUNT_MIN = 2;        // минимум торнадо внутри циклона
export const CYCLONE_TORNADO_COUNT_MAX = 4;        // максимум торнадо внутри циклона
export const CYCLONE_TORNADO_SPAWN_RADIUS = 12;   // радиус появления торнадо вокруг эпицентра
export const CYCLONE_METEORS_ENABLED = true;       // метеориты во время циклона
export const CYCLONE_INTENSITY_DAY_SCALE = 0.12;  // рост интенсивности за игровой день
export const CYCLONE_INTENSITY_NIGHT_BONUS = 0.35; // бонус ночью
export const CYCLONE_INTENSITY_MAX = 3.0;          // верхний предел интенсивности
export const CYCLONE_SCREEN_DARKNESS_TICKS = 80;   // длительность тревожного экранный эффекта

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
export const METEOR_WEIGHT = 6;               // шанс выбора (увеличен: метеориты падают чаще)
export const METEOR_DURATION_SECONDS = 70;    // сколько длится метеоритный дождь
export const METEOR_INTERVAL_SECONDS = 3;     // пауза между метеоритами (чаще)
export const METEOR_RADIUS_MIN = 8;           // метеорит падает от игрока не ближе
export const METEOR_RADIUS_MAX = 26;          // и не дальше
export const METEOR_FALL_TICKS = 25;          // время падения (быстрее)
export const METEOR_EXPLOSION_RADIUS = 9;     // радиус взрыва (в 3 раза больше)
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

// ===== ШКВАЛ =====
export const SQUALL_ENABLED = true;
export const SQUALL_WEIGHT = 3;
export const SQUALL_DURATION_SECONDS = 60;
export const SQUALL_WIND_STRENGTH = 0.12;

// ===== СУПЕРЯЧЕЙКА =====
export const SUPERCELL_ENABLED = true;
export const SUPERCELL_WEIGHT = 2;
export const SUPERCELL_DURATION_SECONDS = 240;

// ===== АТМОСФЕРА / СИМУЛЯЦИЯ ПОГОДЫ =====
export const ATMOSPHERE_UPDATE_TICKS = 20;
export const STORM_SPAWN_CHANCE = 0.08;
