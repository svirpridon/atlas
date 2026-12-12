#!/usr/bin/env bash
# Export Homecoming game data into ./game_data using CoH Sidekick's bin-crawler.
#
# Reads the game client's own files from a local Homecoming install. Sidekick's
# tools are kept in a gitignored sparse clone at ./sidekick (tools only, no app).
#
#   COH_ASSETS  the install's assets dir (default: the Proton install below)
set -euo pipefail
cd "$(dirname "$0")/.."

ASSETS="${COH_ASSETS:-$HOME/Games/Homecoming/pfx/drive_c/Games/Homecoming/assets}"
OUT="$PWD/game_data"
SIDEKICK_URL=https://github.com/wednesdaywoe/CoH-Sidekick

if [ ! -f "$ASSETS/live/bin.pigg" ]; then
  echo "No Homecoming install at $ASSETS (set COH_ASSETS)" >&2
  exit 1
fi

if [ ! -d sidekick ]; then
  git clone --depth 1 --filter=blob:none --sparse "$SIDEKICK_URL" sidekick
  git -C sidekick sparse-checkout set tools/bin-crawler tools/pigg-wrangler
else
  git -C sidekick fetch --depth 1 origin
  git -C sidekick reset --hard FETCH_HEAD
fi

rm -rf "$OUT"
mkdir -p "$OUT"

cd sidekick/tools/bin-crawler
python3 -m bin_crawler.export_powers --assets-dir "$ASSETS/live" --allow-unregistered-source --output-dir "$OUT/powers"
python3 -m bin_crawler.export_classes --assets-dir "$ASSETS/live" --allow-unregistered-source --output-dir "$OUT/tables"
# Summoned entities (pets, and pseudopets like Rain of Fire's) and the powers they have.
python3 -m bin_crawler.export_entities --assets-dir "$ASSETS/live" --allow-unregistered-source --output-dir "$OUT/entities"
cd - > /dev/null

cat > "$OUT/source.json" <<EOF
{
  "revision": "homecoming-$(date -r "$ASSETS/live/bin.pigg" +%Y%m%d)",
  "assets": "$ASSETS",
  "sidekick": "$(git -C sidekick rev-parse --short HEAD)"
}
EOF
echo "Exported to $OUT"
