#!/bin/bash
set -euo pipefail
app=${1:?Usage: verify-mas-bundle.sh path/to/iViewer.app}
plugin="$app/Contents/PlugIns/iViewerQuickLook.appex"
[[ -d "$plugin" ]] || { echo "Missing $plugin" >&2; exit 1; }
temp=$(mktemp -d)
trap 'rm -rf "$temp"' EXIT
for bundle in "$app" "$app"/Contents/PlugIns/*.appex; do
    codesign --verify --strict "$bundle"
    codesign -d --entitlements - --xml "$bundle" > "$temp/entitlements.plist"
    python3 - "$bundle" "$temp/entitlements.plist" "$(dirname "$0")/.." <<'PY'
import os, plistlib, re, subprocess, sys
from pathlib import Path
bundle = Path(sys.argv[1]); contents = bundle / 'Contents'
with (contents / 'Info.plist').open('rb') as f: info = plistlib.load(f)
identifier = 'com.chieworks.iviewer' + ('.QuickLook' if bundle.suffix == '.appex' else '')
if info['CFBundleIdentifier'] != identifier: sys.exit(f'{bundle}: expected {identifier}')
host = bundle if bundle.suffix == '.app' else bundle.parents[2]
with (host / 'Contents/Info.plist').open('rb') as f: host_info = plistlib.load(f)
for key, override in [('CFBundleShortVersionString', 'EXPECTED_VERSION'), ('CFBundleVersion', 'EXPECTED_BUILD')]:
    if info[key] != os.environ.get(override, host_info[key]): sys.exit(f'{bundle}: incorrect {key}')
with open(sys.argv[2], 'rb') as f: entitlements = plistlib.load(f)
# Provisioned signatures can add identity fields to the target's entitlements.
signature = subprocess.check_output(['codesign', '-dv', '--verbose=4', bundle], stderr=subprocess.STDOUT, text=True)
team = re.search(r'^TeamIdentifier=([A-Z0-9]+)$', signature, re.M)
if team:
    if entitlements.pop('com.apple.developer.team-identifier', team[1]) != team[1]: sys.exit('Incorrect team entitlement')
    app_id = entitlements.pop('com.apple.application-identifier', None)
    if app_id is not None and not re.fullmatch(r'[A-Z0-9]{10}\.' + re.escape(identifier), app_id): sys.exit('Incorrect application identifier')
if entitlements.get('com.apple.security.get-task-allow') is False or os.environ.get('VERIFY_DEVELOPMENT') == '1':
    entitlements.pop('com.apple.security.get-task-allow', None)
if entitlements.get('com.apple.security.app-sandbox') is not True:
    sys.exit(f'{bundle}: missing App Sandbox')
if bundle.suffix == '.app':
    expected = ('app-sandbox', 'network.client', 'files.user-selected.read-write', 'files.bookmarks.app-scope', 'print')
    if entitlements != {'com.apple.security.' + key: True for key in expected}:
        sys.exit(f'{bundle}: unexpected app entitlements {sorted(entitlements)}')
else:
    if entitlements != {'com.apple.security.app-sandbox': True}:
        sys.exit(f'{bundle}: unexpected extension entitlements {sorted(entitlements)}')
resources = contents / 'Resources'
root = Path(sys.argv[3])
for name in ('LICENSE', 'THIRD_PARTY_NOTICES.txt'):
    if (resources / name).read_bytes() != (root / name).read_bytes(): sys.exit(f'{bundle}: incorrect {name}')
notices = (resources / 'THIRD_PARTY_NOTICES.txt').read_text()
for pattern in [r'vega-lite@[^\n]+BSD-3-Clause\s+Copyright[^=]+Redistributions in binary form', r'KaTeX font assets — OFL-1.1', r'SIL OPEN FONT LICENSE\s+Version 1.1', r'PERMISSION & CONDITIONS']:
    if not re.search(pattern, notices, re.I): sys.exit(f'{bundle}: missing notice {pattern}')
with (resources / 'PrivacyInfo.xcprivacy').open('rb') as f: privacy = plistlib.load(f)
if privacy.get('NSPrivacyTracking') is not False or any(privacy.get(key) != [] for key in ('NSPrivacyTrackingDomains', 'NSPrivacyCollectedDataTypes')):
    sys.exit(f'{bundle}: unexpected privacy declaration')
web = resources / ('WebApp' if bundle.suffix == '.app' else 'QuickLook')
entry = web / ('index.html' if bundle.suffix == '.app' else 'quicklook-ssr.js')
if bundle.suffix == '.appex' and not (web / 'quicklook.css').is_file(): sys.exit('Missing preview styles')
if not entry.is_file(): sys.exit(f'Missing web entry in {web}')
if bundle.suffix == '.app' and "connect-src 'none'" not in entry.read_text():
    sys.exit(f'{entry}: missing offline CSP')
# Reject remotely hosted assets, including protocol-relative hosts. XML namespace
# identifiers identify standards and are never dereferenced by the reader.
remote = re.compile(rb'(?:https?:)?//(?:[a-z0-9-]+\.)+[a-z]{2,}', re.I)
for asset in web.rglob('*'):
    if asset.is_file() and asset.suffix.lower() in ('.html','.htm','.js','.mjs','.css','.json','.svg','.map','.xml','.wasm'):
        data = asset.read_bytes().replace(rb'\/\/', b'//')
        namespaces = rb'http://www\.w3\.org/(?:2000/svg|1999/xlink|1998/Math/MathML|1999/xhtml|2000/xmlns/|XML/1998/namespace|2001/XMLSchema-instance)'
        data = re.sub(namespaces + rb'''(?=["'\s<])''', b'', data)
        if asset.name.startswith('docx-builder-'):
            # OOXML namespace names and relationship types serialized into the ZIP.
            data = re.sub(rb'''"http://(?:schemas\.microsoft\.com/office|schemas\.openxmlformats\.org/(?:drawingml|markup-compatibility|officeDocument|package|wordprocessingml))(?:/[a-zA-Z0-9-]+)*"''', b'""', data)
            data = re.sub(rb'"http://purl\.org/dc/(?:dcmitype|elements/1\.1|terms)/"', b'""', data)
        if asset.suffix in ('.js', '.mjs'):
            # Bundled parser diagnostics refer readers to documentation. Match the
            # surrounding prose so a URL used in a resource load still fails.
            prose = rb'(?:see:?|Visit|report this to|report this issue at|open an issue at:|Read more here:|Migration guide:|' + '迁移指南:'.encode() + rb'|views yet \(|\[release notes\]\()\s*'
            docs = rb'https://(?:github\.com|chevrotain\.io/docs|answers\.microsoft\.com|langium\.org/docs|en\.wikipedia\.org/wiki|evilmartians\.com/chronicles|www\.w3ctech\.com/topic)/'
            data = re.sub(prose + docs, b'', data, flags=re.I)
            data = data.replace(b'$schema:"https://vega.github.io/schema/vega/v6.json"', b'')
        match = remote.search(data)
        if match: sys.exit(f'{asset}: external URL {match[0]!r}')
uti = 'com.chieworks.iviewer.markdown'
if bundle.suffix == '.app':
    if uti not in [item['UTTypeIdentifier'] for item in info['UTExportedTypeDeclarations']]: sys.exit('Missing exported Markdown UTI')
    if info.get('CFBundleIconName') != 'AppIcon': sys.exit('Missing AppIcon plist entry')
    for name in ('AppIcon.icns', 'Assets.car'):
        if not (resources / name).stat().st_size: sys.exit(f'Empty {name}')
if bundle.suffix == '.appex':
    extension = info['NSExtension']
    if uti not in extension['NSExtensionAttributes']['QLSupportedContentTypes']: sys.exit('Missing preview Markdown UTI')
    if extension['NSExtensionAttributes'].get('QLIsDataBasedPreview') is not True or not extension['NSExtensionPrincipalClass'].endswith('.PreviewProvider'):
        sys.exit(f'{bundle}: expected a data-based Quick Look provider')
binary = contents / 'MacOS' / info['CFBundleExecutable']
subprocess.run(['lipo','-info',binary], check=True)
architectures = subprocess.check_output(['lipo', '-archs', binary], text=True).split()
if not {'arm64', 'x86_64'}.issubset(architectures): sys.exit(f'{binary}: expected arm64 and x86_64')
print(f'{bundle.name}: verified redistribution notices, sandbox, offline assets, privacy manifest and architectures')
PY
done
