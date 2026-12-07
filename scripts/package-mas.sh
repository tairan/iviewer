#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
source scripts/package-common.sh
dry_run=false
upload=false
usage='package-mas.sh [--dry-run | --upload] [--skip-web-build] [--version V] [--build-number N] [--output-dir DIR]'
while (($#)); do
    case $1 in
        --dry-run) dry_run=true; shift ;;
        --upload) upload=true; shift ;;
        --skip-web-build) skip_web=true; shift ;;
        --version) version=${2:?Missing version}; shift 2 ;;
        --build-number) build_number=${2:?Missing build number}; shift 2 ;;
        --output-dir) output_dir=${2:?Missing output directory}; shift 2 ;;
        --help|-h) echo "$usage"; exit 0 ;;
        *) fail "$usage" ;;
    esac
done
if [[ $dry_run == true && $upload == true ]]; then fail "$usage"; fi
if [[ $dry_run == false ]]; then
    team=${DEVELOPMENT_TEAM:-${APPLE_TEAM_ID:?Set DEVELOPMENT_TEAM or APPLE_TEAM_ID}}
    : "${MAS_APP_PROFILE:?Set the app profile name or UUID}" "${MAS_QUICKLOOK_PROFILE:?Set the extension profile name or UUID}"
    [[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || fail 'The App Store requires a three-part numeric version'
fi
if [[ $upload == true ]]; then
    : "${ASC_KEY_ID:?}" "${ASC_ISSUER_ID:?}" "${ASC_KEY_PATH:?}"
    [[ -r $ASC_KEY_PATH ]] || fail 'Unreadable App Store Connect API key'
fi
prepare_package
work=$(mktemp -d "$PWD/build/mas.XXXXXX")
archive="$work/iViewer.xcarchive"
if [[ $dry_run == true ]]; then
    signing=("${adhoc[@]}")
else
    signing=(-xcconfig macOS/Config/AppStore.xcconfig "DEVELOPMENT_TEAM=$team"
        "IVIEWER_APP_PROFILE=$MAS_APP_PROFILE" "IVIEWER_QUICKLOOK_PROFILE=$MAS_QUICKLOOK_PROFILE")
fi
"${xcode[@]}" -derivedDataPath "$PWD/build/mas-dd" -archivePath "$archive" "${signing[@]}" archive
app_path=$(/usr/libexec/PlistBuddy -c 'Print :ApplicationProperties:ApplicationPath' "$archive/Info.plist")
[[ $app_path == Applications/iViewer.app ]] || fail 'Expected a single application archive'
verify_package "$archive/Products/$app_path"
echo "Verified archive: $archive"
if [[ $dry_run == true ]]; then exit 0; fi
python3 - "$work/ExportOptions.plist" "$team" "$MAS_APP_PROFILE" "$MAS_QUICKLOOK_PROFILE" <<'PY'
import plistlib, sys
with open('macOS/ExportOptions/AppStore.plist', 'rb') as f:
    options = plistlib.load(f)
options.update(teamID=sys.argv[2], provisioningProfiles={
    'com.chieworks.iviewer': sys.argv[3], 'com.chieworks.iviewer.QuickLook': sys.argv[4]})
with open(sys.argv[1], 'wb') as f:
    plistlib.dump(options, f)
PY
xcodebuild -exportArchive -archivePath "$archive" -exportOptionsPlist "$work/ExportOptions.plist" -exportPath "$work/export"
pkg="$output_dir/iViewer-$version-mas.pkg"
installers=("$work/export/"*.pkg)
[[ ${#installers[@]} == 1 && -s ${installers[0]} ]] || fail 'Expected one exported PKG'
mv "${installers[0]}" "$pkg"
echo "Exported $pkg"
if [[ $upload == true ]]; then
    # Xcode 16 altool looks up the key by filename and requires the numeric app ID.
    key_dir=$(mktemp -d)
    trap 'rm -rf "$key_dir"' EXIT
    install -m 600 "$ASC_KEY_PATH" "$key_dir/AuthKey_$ASC_KEY_ID.p8"
    export API_PRIVATE_KEYS_DIR="$key_dir"
    help=$(xcrun altool --help 2>&1 || true)
    if [[ $help == *--p8-file-path* ]]; then
        xcrun altool --upload-package "$pkg" --api-key "$ASC_KEY_ID" --api-issuer "$ASC_ISSUER_ID" --p8-file-path "$ASC_KEY_PATH"
    else
        xcrun altool --upload-package "$pkg" --type macos --team-id "$team" --apple-id "${ASC_APP_ID:?Set the numeric App Store app ID}" \
            --bundle-id com.chieworks.iviewer --bundle-version "$build_number" --bundle-short-version-string "$version" \
            --apiKey "$ASC_KEY_ID" --apiIssuer "$ASC_ISSUER_ID"
    fi
fi
