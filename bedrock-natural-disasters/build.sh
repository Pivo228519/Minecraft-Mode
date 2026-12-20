#!/usr/bin/env bash
# Собирает NaturalDisasters.mcaddon из двух паков и проверяет архив.
set -euo pipefail
cd "$(dirname "$0")"

# 1. Проверка JSON манифестов
node -e '
const fs = require("fs");
for (const f of ["NaturalDisasters_BP/manifest.json", "NaturalDisasters_RP/manifest.json"]) {
  JSON.parse(fs.readFileSync(f, "utf8"));
  console.log("JSON OK:", f);
}
const bp = JSON.parse(fs.readFileSync("NaturalDisasters_BP/manifest.json", "utf8"));
const rp = JSON.parse(fs.readFileSync("NaturalDisasters_RP/manifest.json", "utf8"));
const deps = bp.dependencies.filter((d) => d.uuid === rp.header.uuid);
if (deps.length !== 1) throw new Error("BP must depend on RP header uuid");
const uuids = [bp.header.uuid, ...bp.modules.map((m) => m.uuid), rp.header.uuid, ...rp.modules.map((m) => m.uuid)];
if (new Set(uuids).size !== uuids.length) throw new Error("Duplicate UUIDs in manifests");
console.log("UUID check OK:", uuids.length, "unique UUIDs");
'

# 2. Проверка синтаксиса скриптов
for f in NaturalDisasters_BP/scripts/*.js; do
  node --check "$f" && echo "JS OK: $f"
done

# 3. Иконка
python3 tools/make_icon.py

# 4. Сборка архива: внутри две папки паков с manifest.json в корне каждой
OUT="NaturalDisasters.mcaddon"
rm -f "$OUT"
zip -r -X -q "$OUT" NaturalDisasters_BP NaturalDisasters_RP \
  -x "*.DS_Store" -x "__MACOSX/*" -x "*/scripts/.*"

# 5. Проверка архива
unzip -t "$OUT"
echo "--- contents ---"
unzip -l "$OUT"
echo "--- size ---"
ls -l "$OUT"
