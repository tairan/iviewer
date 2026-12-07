# Sourced by the packaging entry points from the repository root.
version=$(<VERSION)
build_number=1
output_dir=dist-packages
skip_web=false

fail() { echo "$*" >&2; exit 1; }

prepare_package() {
    python3 scripts/release-version.py "$version" "$build_number"
    if [[ $skip_web == false ]]; then scripts/build-web.sh; fi
    node scripts/audit-licenses.mjs
    mkdir -p "$output_dir" build
    output_dir=$(cd "$output_dir" && pwd)
    xcode=(xcodebuild -project macOS/iViewer.xcodeproj -scheme iViewer -configuration Release
        -destination generic/platform=macOS 'ARCHS=arm64 x86_64' ONLY_ACTIVE_ARCH=NO
        "MARKETING_VERSION=$version" "CURRENT_PROJECT_VERSION=$build_number")
    adhoc=(CODE_SIGN_STYLE=Manual CODE_SIGN_IDENTITY=- CODE_SIGNING_REQUIRED=NO DEVELOPMENT_TEAM=)
}

verify_package() {
    EXPECTED_VERSION="$version" EXPECTED_BUILD="$build_number" scripts/verify-mas-bundle.sh "$1"
}
