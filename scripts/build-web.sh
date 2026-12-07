#!/bin/bash
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
if [[ ! -f "$root/fixtures/07-large-5mb.md" ]]; then node "$root/scripts/generate-large-fixture.mjs"; fi
cd "$root/web-engine"
pnpm run build
# Inventory the exact emitted assets and stage both bundles' redistribution texts.
node ../scripts/audit-licenses.mjs --write
copy_bundle() {
    local source=$1 destination=$2
    test -s "$source/$3"
    mkdir -p "$destination"
    rsync -a --delete "$source/" "$destination/"
    echo "Copied $source to ${destination#"$root/"}"
}
copy_bundle dist/app "$root/macOS/iViewer/Resources/WebApp" index.html
copy_bundle dist/quicklook "$root/macOS/iViewerQuickLook/Resources/QuickLook" quicklook-ssr.js
