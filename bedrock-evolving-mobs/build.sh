#!/usr/bin/env bash
# Собирает EvolvingMobs.mcaddon из двух паков и проверяет архив.
set -euo pipefail
cd "$(dirname "$0")"

# 1. Текстуры и иконки (рисуются кодом, python3)
python3 tools/make_textures.py
test -f EvolvingMobs_BP/pack_icon.png && test -f EvolvingMobs_RP/pack_icon.png && echo "Pack icons OK"
test -f EvolvingMobs_RP/textures/items/evolution.png && echo "Item texture OK"

# 2. Проверка JSON манифестов, предмета, текстур и переводов
node -e '
const fs = require("fs");
for (const f of [
  "EvolvingMobs_BP/manifest.json",
  "EvolvingMobs_RP/manifest.json",
  "EvolvingMobs_BP/items/evolution.json",
  "EvolvingMobs_RP/textures/item_texture.json",
  "EvolvingMobs_RP/texts/languages.json",
]) {
  JSON.parse(fs.readFileSync(f, "utf8"));
  console.log("JSON OK:", f);
}
const bp = JSON.parse(fs.readFileSync("EvolvingMobs_BP/manifest.json", "utf8"));
const rp = JSON.parse(fs.readFileSync("EvolvingMobs_RP/manifest.json", "utf8"));
const bpv = bp.header.version.join(".");
const rpv = rp.header.version.join(".");
if (bpv !== rpv) throw new Error("BP and RP versions must match: " + bpv + " vs " + rpv);
if (bpv !== "1.0.0") throw new Error("Expected addon version 1.0.0, got " + bpv);
for (const pack of [bp, rp]) {
  if (!Array.isArray(pack.header.min_engine_version) || pack.header.min_engine_version.length !== 3) {
    throw new Error("min_engine_version must be a 3-number array");
  }
  if (pack.header.min_engine_version.join(".") !== "1.26.70") {
    throw new Error("min_engine_version must be 1.26.70, got " + pack.header.min_engine_version.join("."));
  }
  const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
  if (!uuidRe.test(pack.header.uuid)) throw new Error("Bad header UUID: " + pack.header.uuid);
  for (const mod of pack.modules) {
    if (!uuidRe.test(mod.uuid)) throw new Error("Bad module UUID: " + mod.uuid);
    if (mod.version.join(".") !== bpv) throw new Error("Module version must match header version: " + mod.uuid);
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
if (scriptMod.language !== "javascript") throw new Error("Script module must be javascript");
if (!fs.existsSync("EvolvingMobs_BP/" + scriptMod.entry)) throw new Error("Script entry not found: " + scriptMod.entry);
const uuids = [bp.header.uuid, ...bp.modules.map((m) => m.uuid), rp.header.uuid, ...rp.modules.map((m) => m.uuid)];
if (new Set(uuids).size !== uuids.length) throw new Error("Duplicate UUIDs in manifests");
console.log("UUID check OK:", uuids.length, "unique UUIDs");
console.log("Versions: BP", bpv, "RP", rpv, "| API", api.version, "| min_engine", bp.header.min_engine_version.join("."));

const item = JSON.parse(fs.readFileSync("EvolvingMobs_BP/items/evolution.json", "utf8"));
const def = item["minecraft:item"];
if (!def) throw new Error("Item JSON has no minecraft:item");
if (String(item.format_version) !== "1.26.70") throw new Error("Item format_version must be 1.26.70");
const id = def.description && def.description.identifier;
if (id !== "evolving_mobs:evolution") throw new Error("Unexpected item identifier: " + id);
const category = def.description.menu_category && def.description.menu_category.category;
if (category !== "items" && category !== "equipment") throw new Error("Bad item menu_category: " + category);
const comps = def.components || {};
if (typeof comps["minecraft:icon"] !== "string") throw new Error("Item must have a string minecraft:icon");
if (comps["minecraft:max_stack_size"] !== 1) throw new Error("Item must not stack (max_stack_size 1)");
const iconKey = comps["minecraft:icon"];
const textures = JSON.parse(fs.readFileSync("EvolvingMobs_RP/textures/item_texture.json", "utf8"));
if (!textures.texture_data || !textures.texture_data[iconKey]) {
  throw new Error("Icon key not found in item_texture.json: " + iconKey);
}
const texPath = textures.texture_data[iconKey].textures;
const png = fs.readFileSync("EvolvingMobs_RP/" + texPath + ".png");
const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
if (!png.subarray(0, 8).equals(sig)) throw new Error("Not a PNG file: " + texPath);
const width = png.readUInt32BE(16);
const height = png.readUInt32BE(20);
if (width !== 16 || height !== 16) throw new Error("Item texture must be 16x16, got " + width + "x" + height);
console.log("Item OK:", id, "| category", category, "| icon", iconKey, "| texture", texPath + ".png", width + "x" + height);

const en = fs.readFileSync("EvolvingMobs_RP/texts/en_US.lang", "utf8");
const ru = fs.readFileSync("EvolvingMobs_RP/texts/ru_RU.lang", "utf8");
if (!en.includes("item." + id + "=Evolution")) throw new Error("English item name is missing");
if (!ru.includes("item." + id + "=Эволюция")) throw new Error("Russian item name is missing");
if (!en.includes("pack.name=Evolving Mobs") || !ru.includes("pack.name=Эволюция мобов")) {
  throw new Error("Pack names are missing");
}
const langs = JSON.parse(fs.readFileSync("EvolvingMobs_RP/texts/languages.json", "utf8"));
if (!langs.includes("en_US") || !langs.includes("ru_RU")) throw new Error("languages.json must list en_US and ru_RU");
console.log("Texts OK: en_US, ru_RU");
'

# 3. Проверка синтаксиса скриптов
for f in EvolvingMobs_BP/scripts/*.js; do
  node --check "$f" && echo "JS OK: $f"
done

# 4. Тесты на заглушках
node --experimental-loader ./tests/loader.mjs ./tests/run-tests.mjs

# 5. Сборка архива: внутри две папки паков с manifest.json в корне каждой
OUT="EvolvingMobs.mcaddon"
rm -f "$OUT"
zip -r -X -q "$OUT" EvolvingMobs_BP EvolvingMobs_RP \
  -x "*.DS_Store" -x "__MACOSX/*" -x "*/scripts/.*"

# 6. Проверка архива
unzip -t "$OUT"
echo "--- contents ---"
unzip -l "$OUT"
echo "--- size ---"
ls -l "$OUT"
sha256sum "$OUT"
