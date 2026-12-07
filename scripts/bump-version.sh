#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
[[ $# -ge 1 && $# -le 2 ]] || { echo 'Usage: bump-version.sh <semver> [build_number]' >&2; exit 2; }
python3 scripts/release-version.py "$@"
python3 - "$@" <<'PY'
import json, re, sys
from pathlib import Path

version = sys.argv[1]
base = Path('macOS/Config/Base.xcconfig')
cask = Path('packaging/homebrew/iviewer.rb')
package = Path('web-engine/package.json')
manifest = json.loads(package.read_text())
manifest['version'] = version

def replace_setting(text, pattern, replacement):
    updated, count = re.subn(pattern, replacement, text, flags=re.M)
    if count != 1:
        sys.exit(f'Expected one setting matching {pattern}')
    return updated

settings = replace_setting(base.read_text(), r'^MARKETING_VERSION = .+$', f'MARKETING_VERSION = {version}')
if len(sys.argv) == 3:
    settings = replace_setting(settings, r'^CURRENT_PROJECT_VERSION = .+$', f'CURRENT_PROJECT_VERSION = {sys.argv[2]}')
formula = replace_setting(cask.read_text(), r'^  version ".+"$', f'  version "{version}"')
base.write_text(settings)
cask.write_text(formula)
package.write_text(json.dumps(manifest, indent=2) + '\n')
Path('VERSION').write_text(version + '\n')
PY
python3 scripts/generate-xcodeproj.py
