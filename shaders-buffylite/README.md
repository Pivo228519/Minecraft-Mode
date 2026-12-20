# Buffy Lite (fork of MakeUp Ultra Fast 9.6b)

Лёгкая сборка шейдеров для Minecraft Java 1.12.2 на слабых телефонах, например Redmi 10 (Helio G88, Mali-G52) в Fold Craft Launcher.

Это форк **MakeUp Ultra Fast 9.6b** (автор Javier Garduño). Оригинал: [GitHub](https://github.com/javiergcim/MakeUpUltraFast), [Modrinth](https://modrinth.com/shader/makeup-ultra-fast-shaders). Лицензия: **GNU LGPL-3.0**, полный текст лежит в файле `LICENSE`. Кредиты автора сохранены в файле `Credits`.

## Что выключено по умолчанию

Настройки соответствуют лёгкому профилю `shadowless_low` из MakeUp:

- тени — `SHADOW_CASTING` закомментирован; `SHADOW_DISTANCE_SLIDER 0`, `SHADOW_QTY_SLIDER 1`;
- ambient occlusion — `AO 0`;
- сглаживание — `AA_TYPE 0`;
- объёмные облака — `V_CLOUDS 0` (используются ванильные облака);
- bloom — `BLOOM` закомментирован;
- объёмный свет — `VOL_LIGHT 0`;
- отражение облаков — `CLOUD_REFLECTION` закомментирован;
- цветные тени — `COLORED_SHADOW` закомментирован;
- глянец материалов — `MATERIAL_GLOSS` закомментирован.

## Что оставлено

- отражения — `REFLECTION_SLIDER 1` (быстрое отражение);
- волны травы и листвы — `WAVING 1`;
- преломление — `REFRACTION 1`;
- отражение солнца и луны — `SUN_REFLECTION 1`;
- цветовая схема — `COLOR_SCHEME 1`;
- туман — `FOG_ACTIVE`;
- динамический свет в руке — `DYN_HAND_LIGHT`.

## Как вернуть эффекты

Все выключенные эффекты можно вернуть в игре: **Настройки → Настройки графики → Шейдеры → Buffy Lite → Настройки шейдера**. Там же меняются тени, AO, сглаживание, облака, bloom, объёмный свет и остальные параметры.

## Файлы

- `shaders/` — исходники шейдера (папка кладётся в `shaderpacks/`).
- `LICENSE` — GNU LGPL-3.0.
- `Credits` — благодарности автора оригинала.
