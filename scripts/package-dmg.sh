#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
source scripts/package-common.sh
mode=${SIGN_MODE:-adhoc}
notarize=false
usage='package-dmg.sh [--sign-mode adhoc|development|developer-id] [--version V] [--build-number N] [--output-dir DIR] [--notarize] [--skip-web-build]'
while (($#)); do
    case $1 in
        --sign-mode) mode=${2:?Missing signing mode}; shift 2 ;;
        --version) version=${2:?Missing version}; shift 2 ;;
        --build-number) build_number=${2:?Missing build number}; shift 2 ;;
        --output-dir) output_dir=${2:?Missing output directory}; shift 2 ;;
        --skip-web-build) skip_web=true; shift ;;
        --notarize) notarize=true; shift ;;
        --help|-h) echo "$usage"; exit 0 ;;
        *) fail "$usage" ;;
    esac
done
case $mode in adhoc|development|developer-id) ;; *) fail "$usage" ;; esac
if [[ $mode == developer-id ]]; then
    if [[ -n ${APPLE_NOTARY_KEY_PATH:-} && -n ${APPLE_NOTARY_KEY_ID:-} && -n ${APPLE_NOTARY_ISSUER_ID:-} ]]; then
        [[ -r $APPLE_NOTARY_KEY_PATH ]] || fail 'Unreadable notary API key'
        notary=(--key "$APPLE_NOTARY_KEY_PATH" --key-id "$APPLE_NOTARY_KEY_ID" --issuer "$APPLE_NOTARY_ISSUER_ID")
        notarize=true
    elif [[ -n ${APPLE_ID:-} && -n ${APPLE_APP_SPECIFIC_PASSWORD:-} && -n ${APPLE_TEAM_ID:-} ]]; then
        notary=(--apple-id "$APPLE_ID" --password "$APPLE_APP_SPECIFIC_PASSWORD" --team-id "$APPLE_TEAM_ID")
        notarize=true
    elif [[ $notarize == true ]]; then
        fail 'Provide the complete notary API key or Apple ID credential set'
    fi
elif [[ $notarize == true ]]; then
    fail 'Notarization requires Developer ID signing'
fi

prepare_package
work=$(mktemp -d "$output_dir/.dmg.XXXXXX")
trap 'rm -rf "$work"' EXIT
case $mode in
    adhoc) signing=("${adhoc[@]}") ;;
    development)
        team=$(scripts/development-team.sh)
        signing=(-xcconfig macOS/Config/Development.xcconfig -allowProvisioningUpdates "DEVELOPMENT_TEAM=$team") ;;
    developer-id)
        # Apply the timestamped signatures explicitly, from the extension outwards.
        signing=(-xcconfig macOS/Config/DeveloperID.xcconfig CODE_SIGNING_ALLOWED=NO) ;;
esac
"${xcode[@]}" -derivedDataPath "$work/dd" "${signing[@]}" build
app="$work/stage/iViewer.app"
mkdir "$work/stage"
ditto "$work/dd/Build/Products/Release/iViewer.app" "$app"
if [[ $mode == developer-id ]]; then
    identity=${DEVELOPER_ID_IDENTITY:-Developer ID Application}
    for target in iViewerQuickLook iViewer; do
        bundle=$app
        if [[ $target == iViewerQuickLook ]]; then bundle="$app/Contents/PlugIns/$target.appex"; fi
        codesign --force --sign "$identity" --options runtime --timestamp --entitlements "macOS/$target/$target.entitlements" "$bundle"
    done
fi
if [[ $mode == development ]]; then VERIFY_DEVELOPMENT=1 verify_package "$app"; else verify_package "$app"; fi

submit() {
    xcrun notarytool submit "$1" "${notary[@]}" --wait --output-format json > "$work/submission.json"
    python3 - "$work/submission.json" <<'PY'
import json, sys
with open(sys.argv[1]) as file:
    receipt = json.load(file)
print('Notary submission', receipt['id'], receipt['status'])
if receipt['status'] != 'Accepted': sys.exit(1)
PY
}
if [[ $notarize == true ]]; then
    ditto -c -k --sequesterRsrc --keepParent "$app" "$work/submission.zip"
    submit "$work/submission.zip"
    xcrun stapler staple "$app"
    xcrun stapler validate "$app"
fi
name="iViewer-$version-universal"
ln -s /Applications "$work/stage/Applications"
for attempt in 1 2 3; do
    if hdiutil create -ov -fs HFS+ -format UDZO -volname iViewer -srcfolder "$work/stage" "$work/$name.dmg"; then break; fi
    [[ $attempt -lt 3 ]] || fail 'hdiutil failed three times'
    sleep "$((attempt * 2))"
done
if [[ $mode == developer-id ]]; then
    codesign --force --timestamp --sign "$identity" "$work/$name.dmg"
    if [[ $notarize == true ]]; then
        submit "$work/$name.dmg"
        xcrun stapler staple "$work/$name.dmg"
        xcrun stapler validate "$work/$name.dmg"
    fi
fi
ditto -c -k --sequesterRsrc --keepParent "$app" "$work/$name.zip"
(cd "$work" && shasum -a 256 "$name.dmg" "$name.zip" > SHA256SUMS.txt)
mv "$work/$name.dmg" "$work/$name.zip" "$work/SHA256SUMS.txt" "$output_dir/"
