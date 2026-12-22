#!/usr/bin/env bash
# Собирает InfiniteTotem.mcaddon из двух паков и проверяет архив.
set -euo pipefail
cd "$(dirname "$0")"

# 1. Проверка JSON манифестов и текстов
node -e '
const fs = require("fs");
for (const f of [
  "InfiniteTotem_BP/manifest.json",
  "InfiniteTotem_RP/manifest.json",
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

# 2. Проверка синтаксиса скриптов
for f in InfiniteTotem_BP/scripts/*.js; do
  node --check "$f" && echo "JS OK: $f"
done

# 3. Иконки паков
python3 tools/make_icon.py
test -f InfiniteTotem_BP/pack_icon.png && test -f InfiniteTotem_RP/pack_icon.png && echo "Pack icons OK"

# 4. Сборка архива: внутри две папки паков с manifest.json в корне каждой
OUT="InfiniteTotem.mcaddon"
rm -f "$OUT"
zip -r -X -q "$OUT" InfiniteTotem_BP InfiniteTotem_RP \
  -x "*.DS_Store" -x "__MACOSX/*" -x "*/scripts/.*"

# 5. Проверка архива
unzip -t "$OUT"
echo "--- contents ---"
unzip -l "$OUT"
echo "--- size ---"
ls -l "$OUT"
