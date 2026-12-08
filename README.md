# iViewer

[![CI](https://github.com/tairan/iviewer/actions/workflows/ci.yml/badge.svg)](https://github.com/tairan/iviewer/actions/workflows/ci.yml) [![Release](https://github.com/tairan/iviewer/actions/workflows/release.yml/badge.svg)](https://github.com/tairan/iviewer/actions/workflows/release.yml)

iViewer is an offline Markdown reader for macOS 13 and later. The web engine renders local documents with syntax highlighting, equations and Mermaid, Vega, Graphviz, draw.io, Canvas, Infographic, PlantUML, ECharts and SVG diagrams. It provides annotations, presentations, and Word, HTML and rich-text exports through the native bridge. The embedded Finder Quick Look extension uses a separate lightweight renderer. Both targets use App Sandbox and bundle their reader assets locally. The project uses the MIT license.

## Install

Download the Universal disk image, open it and drag iViewer into Applications. The release includes a ZIP and SHA-256 checksums. [GitHub Releases](https://github.com/tairan/iviewer/releases/latest)

To install the same DMG with Homebrew, add this repository as a tap.

```sh
brew tap tairan/iviewer https://github.com/tairan/iviewer.git
brew install --cask tairan/iviewer/iviewer
```

## Layout

| Path | Contents |
| --- | --- |
| `macOS/iViewerCore` | Foundation-based Swift package for the bridge, bookmarks, file watching, navigation, reading progress, annotations and workspace tree |
| `macOS/iViewer.xcodeproj` | App, embedded Quick Look extension, hosted XCTest and XCUITest targets |
| `web-engine` | TypeScript entry points and independent Vite builds for the app and preview |
| `fixtures` | Nine sample sets shared by native, web and export acceptance tests |
| `scripts` | Dependency audit, deterministic generators, web resource copy and signed bundle verifier |
| `docs` | Product requirements, architecture and full-product acceptance plan |

The native reader loads `iviewer-app://bundle/index.html`, receives `ready` and sends a typed `renderDocument` message. The `iviewer-local` handler checks a security-scoped folder grant before serving an image. The Finder extension evaluates its bundled Markdown renderer in JavaScriptCore and returns self-contained HTML through `QLPreviewReply`. It reads at most 200 KiB per preview and uses only the App Sandbox entitlement.

## Build and test

Use Xcode, Node 24, pnpm 12.26.0 and Python 3.9 or newer. Run these commands from the repository root.

```sh
make bootstrap
make build
make audit test-web test-native
make test-ui   # Uses the unlocked macOS desktop
```

`make build` stages both offline web bundles and builds an ad-hoc signed Debug app in `build/dd/Build/Products/Debug`. For a local Apple Development signature, copy `macOS/Config/Local.xcconfig.example` to `macOS/Config/Local.xcconfig`, enter your team ID and run `make build-dev`. You can also open the generated project in Xcode after `make web`.

`make package-dmg` creates a Universal DMG, ZIP and checksum manifest in `dist-packages/`. `make package-mas-dry-run` creates and verifies an application archive. Run `make help` for all targets. For notarization, App Store provisioning and the tag workflow, see the [release guide](docs/RELEASE_GUIDE.md).

## Verify a universal bundle

```sh
xcodebuild -project macOS/iViewer.xcodeproj -scheme iViewer -configuration Release \
  -destination 'generic/platform=macOS' -derivedDataPath DerivedData \
  'ARCHS=arm64 x86_64' ONLY_ACTIVE_ARCH=NO CODE_SIGN_IDENTITY=- build
scripts/verify-mas-bundle.sh DerivedData/Build/Products/Release/iViewer.app
```

The verifier reads signed entitlements, scans packaged web assets for external URLs, parses privacy manifests and checks both executable slices. The audit evaluates installed npm license expressions and the Swift package manifest. DOMPurify uses its Apache-2.0 option. The DOT parser and layout dependencies, upstream attributions and other license selections are recorded in [NOTICE](NOTICE).
