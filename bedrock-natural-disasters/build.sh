#!/usr/bin/env bash
# Собирает NaturalDisasters.mcaddon из двух паков и проверяет архив.
set -euo pipefail
cd "$(dirname "$0")"

# 1. Проверка JSON манифестов, предмета и текстур
node -e '
const fs = require("fs");
for (const f of [
  "NaturalDisasters_BP/manifest.json",
  "NaturalDisasters_RP/manifest.json",
  "NaturalDisasters_BP/items/disaster_remote.json",
  "NaturalDisasters_RP/textures/item_texture.json",
]) {
  JSON.parse(fs.readFileSync(f, "utf8"));
  console.log("JSON OK:", f);
}
const bp = JSON.parse(fs.readFileSync("NaturalDisasters_BP/manifest.json", "utf8"));
const rp = JSON.parse(fs.readFileSync("NaturalDisasters_RP/manifest.json", "utf8"));
const deps = bp.dependencies.filter((d) => d.uuid === rp.header.uuid);
if (deps.length !== 1) throw new Error("BP must depend on RP header uuid");
if (deps[0].version.join(".") !== rp.header.version.join(".")) throw new Error("BP->RP dependency version must match RP header version");
const uuids = [bp.header.uuid, ...bp.modules.map((m) => m.uuid), rp.header.uuid, ...rp.modules.map((m) => m.uuid)];
if (new Set(uuids).size !== uuids.length) throw new Error("Duplicate UUIDs in manifests");
console.log("UUID check OK:", uuids.length, "unique UUIDs");
console.log("Versions: BP", bp.header.version.join("."), "RP", rp.header.version.join("."));
const item = JSON.parse(fs.readFileSync("NaturalDisasters_BP/items/disaster_remote.json", "utf8"));
const iconName = item["minecraft:item"].components["minecraft:icon"].textures.default;
const tex = JSON.parse(fs.readFileSync("NaturalDisasters_RP/textures/item_texture.json", "utf8"));
if (!tex.texture_data[iconName]) throw new Error("item_texture.json has no key " + iconName);
console.log("Item icon OK:", item["minecraft:item"].description.identifier, "->", iconName);
'

# 2. Проверка синтаксиса скриптов
for f in NaturalDisasters_BP/scripts/*.js; do
  node --check "$f" && echo "JS OK: $f"
done

# 3. Иконки паков и иконка предмета
python3 tools/make_icon.py
python3 tools/make_remote_icon.py
python3 tools/make_particle_textures.py
python3 tools/make_instrument_icons.py

# 4. Проверка, что иконка предмета на месте
test -f NaturalDisasters_RP/textures/items/nd_disaster_remote.png && echo "Item texture OK"
for f in nd_weather_radar nd_anemometer nd_barometer nd_thermometer nd_hygrometer; do test -f NaturalDisasters_RP/textures/items/$f.png && echo "OK: $f"; done
for f in NaturalDisasters_RP/particles/*.json; do
  node -e "JSON.parse(require('fs').readFileSync('$f','utf8')); console.log('JSON OK:', '$f');"
done
test -f NaturalDisasters_RP/textures/particle/nd_tornado_funnel.png && echo "Particle textures OK"
for f in NaturalDisasters_RP/textures/particle/nd_meteor_core.png NaturalDisasters_RP/textures/particle/nd_meteor_trail.png NaturalDisasters_RP/textures/particle/nd_meteor_smoke.png; do test -f "$f" && echo "OK: $f"; done

# 5. Сборка архива: внутри две папки паков с manifest.json в корне каждой
OUT="NaturalDisasters.mcaddon"
rm -f "$OUT"
zip -r -X -q "$OUT" NaturalDisasters_BP NaturalDisasters_RP \
  -x "*.DS_Store" -x "__MACOSX/*" -x "*/scripts/.*"

# 6. Проверка архива
unzip -t "$OUT"
echo "--- contents ---"
unzip -l "$OUT"
echo "--- size ---"
ls -l "$OUT"
