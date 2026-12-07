#!/bin/bash
set -euo pipefail
umask 077
keychain="$RUNNER_TEMP/iviewer-signing.keychain-db"
password=$(openssl rand -hex 32)
p12=$(mktemp "$RUNNER_TEMP/signing.XXXXXX")
trap 'rm -f "$p12"' EXIT
printf %s "${SIGNING_P12:?Missing base64 PKCS12}" | /usr/bin/base64 -D > "$p12"
security create-keychain -p "$password" "$keychain"
security set-keychain-settings -lut 21600 "$keychain"
security unlock-keychain -p "$password" "$keychain"
security import "$p12" -k "$keychain" -P "${SIGNING_P12_PASSWORD:?Missing PKCS12 password}" -T /usr/bin/codesign -T /usr/bin/productbuild
security set-key-partition-list -S apple-tool:,apple:,codesign: -s -k "$password" "$keychain" >/dev/null
keychains=("$keychain")
while IFS='"' read -r _ path _; do
    if [[ -n $path && $path != "$keychain" ]]; then keychains+=("$path"); fi
done < <(security list-keychains -d user)
security list-keychains -d user -s "${keychains[@]}"
