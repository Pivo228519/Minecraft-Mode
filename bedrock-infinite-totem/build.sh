#!/usr/bin/env bash
# Собирает InfiniteTotem.mcaddon из двух паков и проверяет архив.
set -euo pipefail
cd "$(dirname "$0")"

# 1. Проверка JSON манифестов, предмета и текстур
node -e '
const fs = require("fs");
for (const f of [
  "InfiniteTotem_BP/manifest.json",
  "InfiniteTotem_RP/manifest.json",
  "InfiniteTotem_BP/items/infinite_totem.json",
  "InfiniteTotem_BP/recipes/infinite_totem.json",
  "InfiniteTotem_RP/textures/item_texture.json",
  "InfiniteTotem_RP/texts/languages.json",
]) {
  JSON.parse(fs.readFileSync(f, "utf8"));
  console.log("JSON OK:", f);
}
const bp = JSON.parse(fs.readFileSync("InfiniteTotem_BP/manifest.json", "utf8"));
const rp = JSON.parse(fs.readFileSync("InfiniteTotem_RP/manifest.json", "utf8"));
const bpv = bp.header.version.join(".");
const rpv = rp.header.version.join(".");
if (!bpv || bpv === "0.0.0") throw new Error("BP version is missing");
if (bpv !== rpv) throw new Error("BP and RP versions must match: " + bpv + " vs " + rpv);
if (bpv !== "1.6.0") throw new Error("Expected addon version 1.6.0, got " + bpv);
for (const pack of [bp, rp]) {
  if (!Array.isArray(pack.header.min_engine_version) || pack.header.min_engine_version.length !== 3) {
    throw new Error("min_engine_version must be a 3-number array");
  }
  for (const mod of pack.modules) {
    if (mod.version.join(".") !== pack.header.version.join(".")) {
      throw new Error("Module version must match header version: " + mod.uuid);
    }
  }
}
const api = bp.dependencies.find((d) => d.module_name === "@minecraft/server");
if (!api) throw new Error("BP must depend on @minecraft/server");
if (api.version.indexOf("beta") >= 0) throw new Error("@minecraft/server dependency must be stable (no beta)");
if (api.version !== "2.12.0") throw new Error("Expected @minecraft/server 2.12.0, got " + api.version);
const rpDep = bp.dependencies.find((d) => d.uuid === rp.header.uuid);
if (!rpDep) throw new Error("BP must depend on RP header uuid");
if (rpDep.version.join(".") !== rpv) throw new Error("BP->RP dependency version must match RP header version");
const scriptMod = bp.modules.find((m) => m.type === "script");
if (!scriptMod) throw new Error("BP must have a script module");
if (!fs.existsSync("InfiniteTotem_BP/" + scriptMod.entry)) throw new Error("Script entry not found: " + scriptMod.entry);
const uuids = [bp.header.uuid, ...bp.modules.map((m) => m.uuid), rp.header.uuid, ...rp.modules.map((m) => m.uuid)];
if (new Set(uuids).size !== uuids.length) throw new Error("Duplicate UUIDs in manifests");
console.log("UUID check OK:", uuids.length, "unique UUIDs");
console.log("Versions: BP", bpv, "RP", rpv, "| API", api.version, "| min_engine", bp.header.min_engine_version.join("."));
'

# 2. Иконки паков и текстура предмета
python3 tools/make_icon.py
python3 tools/make_item_texture.py
test -f InfiniteTotem_BP/pack_icon.png && test -f InfiniteTotem_RP/pack_icon.png && echo "Pack icons OK"
test -f InfiniteTotem_RP/textures/items/infinite_totem.png && echo "Item texture OK"

# 3. Проверка предмета: идентификатор, творческий раздел, иконка, текстура, переводы
node -e '
const fs = require("fs");
const item = JSON.parse(fs.readFileSync("InfiniteTotem_BP/items/infinite_totem.json", "utf8"));
const def = item["minecraft:item"];
if (!def) throw new Error("Item JSON has no minecraft:item");
if (!item.format_version) throw new Error("Item JSON has no format_version");
const id = def.description && def.description.identifier;
if (id !== "infinite_totem:infinite_totem") throw new Error("Unexpected item identifier: " + id);
const category = def.description.menu_category && def.description.menu_category.category;
if (category !== "items" && category !== "equipment") {
  throw new Error("Item must be in creative category items or equipment, got: " + category);
}
const comps = def.components || {};
if (typeof comps["minecraft:icon"] !== "string") throw new Error("Item must have a string minecraft:icon");
if (comps["minecraft:glint"] !== true) throw new Error("Item must have minecraft:glint: true (enchanted look)");
const iconKey = comps["minecraft:icon"];
const textures = JSON.parse(fs.readFileSync("InfiniteTotem_RP/textures/item_texture.json", "utf8"));
if (!textures.texture_data || !textures.texture_data[iconKey]) {
  throw new Error("Icon key not found in item_texture.json: " + iconKey);
}
const texPath = textures.texture_data[iconKey].textures;
if (typeof texPath !== "string") throw new Error("Texture path is missing for " + iconKey);
const pngPath = "InfiniteTotem_RP/" + texPath + ".png";
const png = fs.readFileSync(pngPath);
const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
if (!png.subarray(0, 8).equals(sig)) throw new Error("Not a PNG file: " + pngPath);
const width = png.readUInt32BE(16);
const height = png.readUInt32BE(20);
if (width !== 16 || height !== 16) throw new Error("Item texture must be 16x16, got " + width + "x" + height);
const vanilla = fs.readFileSync("tools/vanilla_totem_of_undying.png");
if (!png.equals(vanilla)) throw new Error("Item texture must be an exact copy of the vanilla Totem of Undying texture (tools/vanilla_totem_of_undying.png)");
console.log("Item OK:", id, "| category", category, "| icon", iconKey, "| glint true | texture", texPath + ".png", width + "x" + height, "(vanilla totem copy, byte-identical)");

const en = fs.readFileSync("InfiniteTotem_RP/texts/en_US.lang", "utf8");
const ru = fs.readFileSync("InfiniteTotem_RP/texts/ru_RU.lang", "utf8");
const key = "item." + id + "=";
if (!en.includes(key) || !en.includes("Infinite Totem")) throw new Error("English item name is missing");
if (!ru.includes(key) || !ru.includes("Бесконечный тотем")) throw new Error("Russian item name is missing");
console.log("Item names OK: en_US = Infinite Totem, ru_RU = Бесконечный тотем");

// Рецепт: бесформенный, 1 тотем бессмертия + 1 звезда Незера + 4 незеритовых слитка.
const recipe = JSON.parse(fs.readFileSync("InfiniteTotem_BP/recipes/infinite_totem.json", "utf8"));
if (String(recipe.format_version) !== "1.26.70") {
  throw new Error("Recipe format_version must be 1.26.70, got " + recipe.format_version);
}
const shapeless = recipe["minecraft:recipe_shapeless"];
if (!shapeless) throw new Error("Recipe must be minecraft:recipe_shapeless");
if (!shapeless.description || shapeless.description.identifier !== "infinite_totem:infinite_totem") {
  throw new Error("Recipe identifier must be infinite_totem:infinite_totem");
}
if (!Array.isArray(shapeless.tags) || !shapeless.tags.includes("crafting_table")) {
  throw new Error("Recipe must have the crafting_table tag");
}
const ingredients = Array.isArray(shapeless.ingredients) ? shapeless.ingredients : [];
const needed = {
  "minecraft:totem_of_undying": 1,
  "minecraft:nether_star": 1,
  "minecraft:netherite_ingot": 4,
};
const counts = {};
let totalItems = 0;
for (const ing of ingredients) {
  if (!ing || typeof ing.item !== "string") throw new Error("Each ingredient must have an item");
  const count = typeof ing.count === "number" ? ing.count : 1;
  if (!Number.isInteger(count) || count < 1) throw new Error("Bad ingredient count: " + count);
  counts[ing.item] = (counts[ing.item] || 0) + count;
  totalItems += count;
}
for (const [id, count] of Object.entries(needed)) {
  if (counts[id] !== count) throw new Error("Recipe needs " + count + "x " + id + ", got " + (counts[id] || 0));
}
if (Object.keys(counts).length !== Object.keys(needed).length) {
  throw new Error("Recipe has unexpected ingredients: " + Object.keys(counts).join(", "));
}
if (totalItems !== 6 || totalItems > 9) throw new Error("Recipe must use 6 items (fits 3x3 grid), got " + totalItems);
if (!shapeless.unlock || !shapeless.unlock.some((u) => u && u.context === "AlwaysUnlocked")) {
  throw new Error("Recipe must be unlocked in the recipe book (AlwaysUnlocked)");
}
if (!shapeless.result || shapeless.result.item !== "infinite_totem:infinite_totem" || (shapeless.result.count || 1) !== 1) {
  throw new Error("Recipe result must be 1x infinite_totem:infinite_totem");
}
console.log("Recipe OK: shapeless, 1 totem_of_undying + 1 nether_star + 4 netherite_ingot -> 1 infinite_totem, AlwaysUnlocked (recipe book)");
'

# 4. Проверка синтаксиса скриптов
for f in InfiniteTotem_BP/scripts/*.js; do
  node --check "$f" && echo "JS OK: $f"
done

# 5. Сборка архива: внутри две папки паков с manifest.json в корне каждой
OUT="InfiniteTotem.mcaddon"
rm -f "$OUT"
zip -r -X -q "$OUT" InfiniteTotem_BP InfiniteTotem_RP \
  -x "*.DS_Store" -x "__MACOSX/*" -x "*/scripts/.*"

# 6. Проверка архива
unzip -t "$OUT"
echo "--- contents ---"
unzip -l "$OUT"
echo "--- size ---"
ls -l "$OUT"
