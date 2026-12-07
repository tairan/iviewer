# Releasing iViewer

`VERSION` identifies the release. The app is `com.chieworks.iviewer`, its embedded preview provider is `com.chieworks.iviewer.QuickLook`, and both declare the same version and build number. Release products contain Intel and Apple silicon executables targeting macOS 13 or later.

## Local builds

1. Select a full Xcode installation and install Node 24, pnpm 12.26.0 and Python 3.9 or newer. CI and the GitHub Release build select Xcode 16.4 on `macos-15`. The store upload job uses Xcode 26.3 for its distribution SDK.
2. Run `make bootstrap` to install the frozen dependencies, WebKit browser and generated fixture. `make build` signs the Debug app ad hoc. `make web` stages the web assets before opening `macOS/iViewer.xcodeproj` directly.
3. For development signing, add your Apple Developer account and an Apple Development certificate in Xcode Settings → Accounts. Copy `macOS/Config/Local.xcconfig.example` to `macOS/Config/Local.xcconfig` and replace `YOUR_TEAM_ID`. Xcode reads the optional local file for both configurations. Keep the local file out of Git.
4. Run `make build-dev` or `make package-dmg-dev`. The scripts enable automatic signing and allow Xcode to update provisioning. Team selection uses `DEVELOPMENT_TEAM` from the environment, then the effective local project setting, then the organizational unit of a valid Apple Development identity. Set the team explicitly if your keychain contains identities for multiple teams. Your team must be able to provision the bundle IDs.

## Universal distribution

Run `make package-dmg` for ad-hoc signing. For public distribution, install a **Developer ID Application** identity with its private key. `DEVELOPER_ID_IDENTITY` optionally selects a specific identity by full name or fingerprint.

```sh
scripts/package-dmg.sh --sign-mode developer-id --notarize --build-number 1
(cd dist-packages && shasum -a 256 -c SHA256SUMS.txt)
```

Provide either `APPLE_NOTARY_KEY_PATH`, `APPLE_NOTARY_KEY_ID` and `APPLE_NOTARY_ISSUER_ID`, or `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD` and `APPLE_TEAM_ID`. A complete credential set enables notarization automatically in Developer ID mode. The packager signs the extension first, signs the containing app with hardened runtime and timestamps, verifies both bundles, submits the zipped app, and staples its ticket before creating the final ZIP and DMG. It also signs, notarizes and staples the disk image. Checksums cover the final files.

`--version` defaults to `VERSION`, `--build-number` defaults to `1`, and `--output-dir` defaults to `dist-packages`. Use `--skip-web-build` after staging web assets from the same checkout. The Homebrew tap resolves `Casks/iviewer.rb` to `packaging/homebrew/iviewer.rb`. The cask uses `sha256 :no_check` because signing, stapling and regenerating the DMG change its bytes. The published checksum manifest identifies each release build.

## Mac App Store

Run `make package-mas-dry-run` to create an ad-hoc `.xcarchive`. The script prints its path under `build/` after validating the archived app, extension, identifiers, versions, entitlements and executable slices.

For a signed installer, install the **Apple Distribution** and **Mac Installer Distribution** identities, including both private keys. Register both explicit bundle IDs, create a Mac App Store distribution profile for each and install them in Xcode. Set `APPLE_TEAM_ID` or `DEVELOPMENT_TEAM`, `MAS_APP_PROFILE` and `MAS_QUICKLOOK_PROFILE` (profile names or UUIDs). Export the installer with an explicit build number.

```sh
scripts/package-mas.sh --build-number 2
```

The script archives with target-specific profiles and exports `dist-packages/iViewer-<version>-mas.pkg` using the App Store export options. Use a three-part numeric version and an unused build number for uploads. Register the app in App Store Connect and set `ASC_KEY_PATH`, `ASC_KEY_ID`, `ASC_ISSUER_ID` and `ASC_APP_ID` (numeric Apple ID for Xcode 16 altool). Add `--upload` to submit the installer with the App Store Connect API key. Confirm processing in App Store Connect before selecting the build for review.

## GitHub Actions secrets

Use repository Actions secrets. Encode binary files and `.p8` files with macOS `base64 -i <file>`. Certificate files must include the private keys. Each signing job creates its own temporary keychain.

| Purpose | Secrets |
| --- | --- |
| Developer ID signing | `APPLE_DEVELOPER_ID_P12` (base64), `APPLE_DEVELOPER_ID_P12_PASSWORD` |
| Notary API key | `APPLE_NOTARY_KEY_P8_BASE64`, `APPLE_NOTARY_KEY_ID`, `APPLE_NOTARY_ISSUER_ID` |
| Alternative notary Apple ID | `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID` |
| MAS signing | `MAS_DISTRIBUTION_P12` (one base64 PKCS#12 containing the distribution and installer identities), `MAS_DISTRIBUTION_P12_PASSWORD`, `APPLE_TEAM_ID` |
| MAS profiles | `MAS_APP_PROFILE_BASE64`, `MAS_QUICKLOOK_PROFILE_BASE64` (separate Mac App Store profiles) |
| MAS upload | `ASC_KEY_P8_BASE64`, `ASC_KEY_ID`, `ASC_ISSUER_ID`. Legacy altool also requires `ASC_APP_ID`. |

With no Developer ID certificate configured, GitHub publishes an ad-hoc build with a Gatekeeper note. Configuring the Developer ID certificate makes successful notarization a release requirement. A tag triggers the App Store upload when the full MAS secret set is present. A manual dispatch requires the `publish_mas` option for an upload. A requested upload with missing secrets fails during preflight.

## Release procedure

1. Run `scripts/bump-version.sh 0.1.0 1` with the intended version and project build number. Omitting the build number preserves the value in `Base.xcconfig`. The script synchronizes `VERSION`, the web manifest, Base configuration and cask, then regenerates the Xcode project and shared scheme.
2. Run `make audit test-web test-native`, then `make test-ui` on an unlocked desktop. Run `make package-dmg package-mas-dry-run`. Verify both SHA-256 entries. Mount the DMG, check that `Applications` points to `/Applications`, run `scripts/verify-mas-bundle.sh` on the mounted app, then eject the image.
3. After review, commit the release inputs and push a `v<VERSION>` tag on that commit. The Release workflow checks the tag, runs the web and native gates, and packages with `GITHUB_RUN_NUMBER` as the build number. A manual run uses the selected ref and the optional version input (default `VERSION`). An existing tag must point to that same commit.
4. Check that GitHub Releases lists the Universal DMG, ZIP and `SHA256SUMS.txt`. For a new release, assets upload to a draft before publication. Rerunning on the same tag replaces the three assets on repositories that allow release edits. Verify the downloaded files and the signing statement in the release notes. Check App Store Connect processing when MAS upload was enabled.
