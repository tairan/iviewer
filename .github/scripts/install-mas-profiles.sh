#!/bin/bash
set -euo pipefail
umask 077
profiles="$HOME/Library/Developer/Xcode/UserData/Provisioning Profiles"
mkdir -p "$profiles"
for target in APP QUICKLOOK; do
    variable="MAS_${target}_PROFILE_BASE64"
    file="$RUNNER_TEMP/$target.provisionprofile"
    printf %s "${!variable:?Missing provisioning profile}" | /usr/bin/base64 -D > "$file"
    security cms -D -i "$file" -o "$file.plist"
    uuid=$(/usr/libexec/PlistBuddy -c 'Print UUID' "$file.plist")
    [[ $uuid =~ ^[0-9A-Fa-f-]{36}$ ]] || exit 1
    install -m 600 "$file" "$profiles/$uuid.provisionprofile"
    echo "MAS_${target}_PROFILE=$uuid" >> "$GITHUB_ENV"
done
