# iViewer (macOS) v1.0 — Round 3 final verification report

**Overall verdict — PASS.** On 2026-12-07, all **109/109** supplied tests passed with **0 failures and 0 skips**. All L1 release checks passed, **16/16 defects are CLOSED**, and the run found **0 new regressions**. All eight PRD §4 modules passed their local L1–L3 gates. External L4 release sign-off remains pending.

| Final finding | Independent Round 3 observation |
|---|---|
| **DEF-06 · Search after live reload** | A WebKit client loaded the freshly built Release app’s web resources at the default 512 KiB threshold. The 540,174-byte document grew to 540,185 bytes on reload. Before scrolling, the offscreen JS fence had a search mark and no Shiki markup. After Shiki replaced the fence, the three visible DOM marks still read `CheckCase`, and the bridge reported 1/3. Next selected the highlighted code at 2/3, Next reached the final prose at 3/3, and Previous returned to the code at 2/3. Lowercase `checkcase` remained unmarked. |
| **DEF-15 · Settings and licenses** | In one newly opened Settings window, all five sidebar rows were simultaneously inside the window and hittable. Direct clicks displayed the Language, Dark theme, Line numbers, Word diagram resolution and license controls respectively. Settings → Permissions & Privacy and Help each opened `THIRD_PARTY_NOTICES.txt` in TextEdit. The probe closed the notices window between routes. The supplied L3-02, L3-09 and `testLanguageWelcomeAndShellAlias` also passed their grant, preference, relaunch, revocation, alias and localization assertions. |
| **DEF-16 · GitHub Dark printing** | A separate native probe exported a one-page A4 heading, paragraph and Shiki fence twice through `ExportCoordinator.printDocument`. An external Core Graphics process drew each PDF at 2× on white in sRGB. With backgrounds off, **1,977,707 / 2,003,960 pixels were pure white (98.69%)**, 10,293 were ink `#111827`, and **zero** were `#1e1e1e` or `#0d1117`. With backgrounds on, **269,574** pixels were `#0d1117`. After each export the WebView was back in Dark Aqua and its screen body was `rgb(13, 17, 23)`. The supplied hosted suite also observed Dark Aqua restoration after print-sheet cancellation. |

## Round 3 execution record

Apple M5 Pro, macOS 27.2.1 (26B131), Xcode 27.2 (27B52), Swift 6.4.2, Node 24.23.0 and pnpm 12.26.0. The desktop was unlocked. The workspace had no Git commit. A SHA-256 manifest identified the 146 nonignored inputs and the 5,330,026-byte F07 fixture. A byte-matched scratch copy and a private copy of the installed dependencies kept build and test writes out of the repository. The web output, staged web resources, Swift build products and DerivedData started absent. The separate native probe project used the same application sources. The 109-test total counts only the supplied suites.

The table gives elapsed wall seconds per command. Some independent commands overlapped. The shell definitions below expand to the recorded argument vectors. Commands run from `$S` unless the table specifies another directory. The evidence directory contains `record.jsonl`, the command logs, three `.xcresult` bundles, both native PDFs, both F09 DOCX files, and the verifier sources.

```bash
V=/tmp/iv-verify-r3-audit
S="$V/src"
D=/tmp/iv-verify-r3-dd
A="$D/Build/Products/Release/iViewer.app"
export TMPDIR="$V/tmp/"
X=(xcodebuild -project macOS/iViewer.xcodeproj -scheme iViewer)
SIG=(CODE_SIGN_IDENTITY=- CODE_SIGNING_REQUIRED=NO)
DBG=("${X[@]}" -configuration Debug -derivedDataPath "$D" "${SIG[@]}")
P=("${X[@]}" -configuration Debug -derivedDataPath "$V/probe-dd" "${SIG[@]}")
```

| Gate | Exact command | Exit | Seconds | Result |
|---|---|---:|---:|---|
| L1 · License inventory | `node scripts/audit-licenses.mjs` | 0 | 1.009 | 423 installed packages, 312 package versions in notices, 60 font assets across 20 faces, 0 violations. |
| L1 · Web build and staging | `scripts/build-web.sh` | 0 | 10.174 | App and Quick Look outputs staged. Build-time audit covered 19 emitted font files and 61 inline fonts. |
| L1 · Universal Release | `"${X[@]}" -configuration Release -derivedDataPath "$D" "${SIG[@]}" build` | 0 | 15.749 | Built the app and embedded extension. |
| L1 · MAS artifacts | `scripts/verify-mas-bundle.sh "$A"` | 0 | 1.071 | 2/2 bundles passed strict signature, entitlements, license, notices, privacy, offline-resource and Universal binary checks. AppIcon passed in the app bundle. |
| L2 · TypeScript | `(cd web-engine && pnpm run typecheck)` | 0 | 0.685 | 0 type errors. |
| L2 · Vitest | `(cd web-engine && pnpm test)` | 0 | 1.053 | 40/40 passed in 4 files. |
| L2 · Playwright WebKit | `(cd web-engine && pnpm run test:e2e)` | 0 | 12.030 | 26/26 passed, including L2-01–13 and all three deferred-search triggers. |
| L3 · SwiftPM | `(cd macOS/iViewerCore && swift test)` | 0 | 10.641 | 13/13 XCTest cases passed. |
| L3 · Hosted XCTest | `"${DBG[@]}" test -only-testing:iViewerTests -resultBundlePath "$V/hosted.xcresult"` | 0 | 22.641 | 19/19 passed (16 reader, 3 Quick Look), 0 layout warnings. |
| L3 · XCUITest | `"${DBG[@]}" test -only-testing:iViewerUITests -resultBundlePath "$V/ui.xcresult"` | 0 | 294.124 | 11/11 passed on the first run, including L3-01–09, language/welcome/alias and presentation. |

| Supplemental command | Exit | Seconds | Result |
|---|---:|---:|---|
| `node scripts/audit-licenses.mjs` after staging | 0 | 0.630 | Rechecked the built fonts and generated notices against the inventory, 0 violations. |
| `(cd "$V" && node release-web.cjs)` | 0 | 1.002 | DEF-06 passed all five observed search states. Produced F09 DOCX at 2× and 3× from the Release resources. |
| `(cd "$V" && python3 artifacts.py)` | 0 | 0.079 | Checked both signed bundles, privacy reasons and notice digests. Parsed all 17 XML/relationship parts and inspected three embedded PNGs in each DOCX. |
| `(cd "$V/probe" && "${P[@]}" build-for-testing)` | 0 | 13.509 | Built the independent PDF, Settings and sidebar probes. |
| `(cd "$V/probe" && "${P[@]}" test-without-building -only-testing:iViewerTests/OutputAudit -only-testing:iViewerUITests/InterfaceAudit -resultBundlePath "$V/probes.xcresult")` | 0 | 38.654 | 3/3 supplemental cases passed. Both PDF exports, five panes, two license routes, Copy Path and Reveal in Finder. |
| `(cd "$V" && xcrun xcresulttool export attachments --path "$V/probes.xcresult" --test-id 'OutputAudit/testPDFPairAndRestoration()' --output-path "$V/pdf-attachments")` | 0 | 0.070 | Recovered the two original PDFs. `manifest.json` maps each attachment to its on/off setting. |
| `(cd "$V" && swift pixels.swift GitHub-Dark-off.pdf GitHub-Dark-on.pdf)` | 0 | 0.357 | 2/2 PDF rasters met their pixel criteria. Both measured 1,190 × 1,684 pixels. |
| `(cd "$V" && python3 results.py)` | 0 | 0.284 | Read both supplied native result summaries, scanned the hosted log for layout diagnostics and matched the 147 input hashes. |

The hosted result reported an empty `runtimeWarnings` array, and its log contained zero invalid-frame or conflicting-constraint diagnostics. The UI result recorded one internal thread-priority warning, also observed in Round 2. The UI suite completed all 11 cases. Release signatures were ad hoc. Both signed executables contained `arm64` and `x86_64`, and both bundles declared macOS 13.0 as their minimum.

## DEF-01–DEF-16 closure summary

| ID | Final status | Round 3 evidence |
|---|---|---|
| DEF-01 · Redistribution materials and fonts | CLOSED | Both Release bundles carried the project `LICENSE` and identical 454,242-byte notices with Vega-Lite BSD and SIL OFL text. Both license routes opened the notices. The prebuild and built-output license audits passed. |
| DEF-02 · Missing app icon | CLOSED | Vitest checked all ten icon slot dimensions. The Release app declared `AppIcon` and contained a 56,122-byte `AppIcon.icns` and 798,136-byte `Assets.car`. |
| DEF-03 · Parent-relative images under a grant | CLOSED | The hosted reader decoded the authorized 192 px PNG. Out-of-grant images remained unreadable, the permission banner appeared, and the handler returned 403 with an empty body. |
| DEF-04 · Cross-tab comment loss | CLOSED | Two live reader windows saved separate comments to one document. Both readers and the disk store contained both comments. Delete and clear propagated. L3-07 restored a review after relaunch and verified the source hash. |
| DEF-05 · Lightbox skipped deferred diagrams | CLOSED | WebKit observed an offscreen DOT block without SVG. Next hydrated it and displayed its `Second` graph in the Lightbox. |
| DEF-06 · Search lost during reload or Shiki hydration | CLOSED | Three visible case-sensitive marks survived reload and hydration. The independent Release probe selected the code match in both directions with the correct bridge count. |
| DEF-07 · DOCX layout fidelity | CLOSED | Both F09 exports had two editable math elements, a native table, all nine cell alignments, four code borders and the expected paragraph spacing. Mermaid, Vega-Lite and local PNG dimensions scaled from 870×130, 172×740 and 384×128 to 1305×195, 258×1110 and 576×192. Vitest checked list indentation. |
| DEF-08 · Separator-only presentation | CLOSED | WebKit detected and navigated a three-page deck without frontmatter to 3/3. The native F05 presentation test advanced, returned to the previous slide and exited to the reader. |
| DEF-09 · Generated Chinese UI | CLOSED | WebKit checked localized metadata and diagram guidance. Hosted Quick Look checked metadata, diagram text and truncation. SwiftPM checked review Markdown headings. XCUITest switched languages and relaunched into the Chinese welcome screen. |
| DEF-10 · Canvas formatting and draw.io disclosure | CLOSED | Vitest verified styled SVG text and source disclosure for simplified shapes. The hosted reader rendered an authorized local `.drawio` with the Chinese disclosure. |
| DEF-11 · Print-background preference on the minimum-OS path | CLOSED | The unguarded bridge carried both values into the DOM. WebKit print media applied the matching background and color scheme. DEF-16 verified native output on the test host. Execution on macOS 13.0–13.2 remains an external compatibility check. |
| DEF-12 · Hosted restoration under `/tmp` | CLOSED | `testRelativeLinkAuthorizationHistorySearchAndViewModes` restored the canonical target from the requested `/tmp/iv-verify-r3-dd` build. All 19 hosted tests passed. |
| DEF-13 · Symlink splits reading and review identity | CLOSED | SwiftPM verified shared progress and annotations through alias and target, deletion through the alias, and migration of legacy progress keys and annotation filenames. |
| DEF-14 · Sidebar actions on non-Markdown files | CLOSED | The independent UI probe found the PNG hidden by default, enabled **Show All Files**, copied the correct canonical path from its row, and used that row’s **Reveal in Finder** action to open the workspace containing the PNG. |
| DEF-15 · Settings panes and license viewer routes | CLOSED | The independent UI probe reached five distinct detail panes by direct clicks and opened the notices separately from Settings and Help. All three previously affected supplied UI cases passed. |
| DEF-16 · Dark canvas with print backgrounds disabled | CLOSED | The independent off/on raster pair met the >95% white, zero forbidden-color and retained-dark-canvas criteria. The native WebView restored its appearance after both exports and after print cancellation. |

## PRD §4 final compliance — 8/8 local gates passed

| Module | Verdict | Round 3 coverage |
|---|---|---|
| 1 · Files, sandbox and workspace navigation | PASS | L3-01–03, SwiftPM, hosted grants and the sidebar probe covered opening, recents, parent-relative assets, grant persistence and revocation, file filtering, history and tabs. |
| 2 · Markdown rendering | PASS | L2-01–05 and L2-13 covered GFM, Shiki, math, all six diagram engines, Lightbox, raw view, sanitation, empty inputs and failed diagrams. |
| 3 · Outline, search, live reload and reading state | PASS | L2-06/07, L3-04/05, SwiftPM and the Release search probe covered outline navigation, case-sensitive counts, atomic reload, viewport retention and saved progress. |
| 4 · Themes and typography | PASS | L2-08 exercised 22 palettes, widths, zoom and contrast. Hosted font/appearance checks and L3-09 covered live application and preference persistence. |
| 5 · Word, PDF, print, HTML, rich text and sharing | PASS | L2-09/10, L3-06, the F09 package inspections and the PDF raster pair covered editable content, native print/save, offline HTML and rich pasteboard data. Hosted tests checked file and clipboard share items. |
| 6 · Review and presentation | PASS | L2-11/12, L3-07, the two-window hosted case and native presentation covered annotation re-anchoring, review export/restoration, deck navigation and Escape. |
| 7 · Quick Look and system entry points | PASS | Hosted Quick Look rendered F01/F03/F06/F07 in 20.11/19.14/15.03/28.23 ms. WebKit checked offline dark-mode preview. L3-08 and the language case checked clipboard-to-Word and the terminal alias. Finder timings are an L4 measurement. |
| 8 · Settings and privacy | PASS | Five direct pane selections, two notices routes, preference persistence, localization and grant revocation passed. Both signed manifests declared tracking false, zero tracking domains and zero collected data types. |

## Remaining external L4 release sign-off

- [ ] **Document compatibility.** Open the 2× and 3× F09 exports in Microsoft Word, Pages and LibreOffice Writer. Check editable equations in Word, heading navigation, tables and diagrams at 200%. Inspect PDF pagination and fonts in Preview, including background printing on macOS 13.0–13.2.
- [ ] **Finder Quick Look.** On a clean RC install, select the shipped provider and measure Finder Space-to-first-visible-frame on F01 and F03 (<300 ms). Verify light/dark appearance and F07 truncation, responsiveness and peak footprint (<60 MB).
- [ ] **Instruments and offline operation.** Measure median cold launch (<500 ms), warm open (<150 ms), single-document footprint (<150 MB), tab-close recovery, idle CPU (<0.5%) and F07 interaction (<1.5 s). Exercise rendering, review, presentation and exports with network interfaces disconnected.
- [ ] **App Store Connect.** Validate a distribution-signed Universal archive and provisioning in Organizer, complete the App Privacy declaration, upload via Transporter and smoke-test a clean TestFlight installation.

<details>
<summary>Historical record — Round 2 verification and original findings</summary>


## Post-fix verification · 2026-12-07

**PASS. DEF-06, DEF-15 and DEF-16 are closed.** All 109 automated tests passed on macOS 27.2.1 (26B131) with Xcode 27.2 (27B52). Each command in the requested verification pipeline exited 0.

| Suite | Passed |
|---|---:|
| Vitest | 40/40 |
| Playwright WebKit | 26/26 |
| iViewerCore SwiftPM | 13/13 |
| Hosted XCTest | 19/19 (16 reader, 3 Quick Look) |
| XCUITest | 11/11 |

- **DEF-06.** After live reload and deferred Shiki highlighting on the 540,174-byte document, WebKit found three visible `CheckCase` marks, including the selected code match. Native received 2/3 after Next. Direct Next and Previous navigation also hydrated an offscreen fence and selected its match. Lowercase `checkcase` was excluded.
- **DEF-15.** XCUITest clicked all five Settings sidebar panes directly. L3-02 and L3-09 verified grant persistence, revocation and the returned authorization banner. Appearance, Rendering and Export preferences survived relaunch. The language case copied the shell alias, switched to Simplified Chinese and relaunched into the localized welcome screen. Both Help and Permissions & Privacy opened the bundled third-party notices in TextEdit.
- **DEF-16.** The GitHub Dark PDF with backgrounds disabled had 1,983,370 pure white pixels out of 2,003,960 (98.97%), 6,797 dark-ink `#111827` pixels and zero `#1e1e1e` or `#0d1117` pixels. With backgrounds enabled, 275,181 pixels retained `#0d1117`. Hosted XCTest also verified restoration of the WebView appearance after PDF export and print-sheet cancellation.

The license audit checked 423 packages with zero violations. The web build, TypeScript check and Release build passed. The MAS bundle verifier passed both the Universal app and its embedded Quick Look extension. Local run logs and the `hosted-final.xcresult` and `ui-final.xcresult` bundles are under `/tmp/iv-round2-fix.Up79Ts`.

## Original independent verification before the fixes

**Overall verdict — FAIL.** On the unlocked Mac, **102 of 105 supplied automated tests passed**. All 18 hosted tests passed under `/tmp`, including restoration and the two-window annotation test. The UI suite passed 8 of 11 and returned exit 65. Both Universal Release bundles passed the MAS artifact checks.

**Round 1 disposition — 13 CLOSED, 1 REOPENED.** DEF-06 still affects search in lazily highlighted code. Two new P2 findings cover Settings navigation in UI automation (DEF-15) and dark backgrounds in PDFs with background printing disabled (DEF-16). Open inventory is **0 P0, 0 P1, 3 P2**. The runnable L3 gate and the zero-open-defect release condition both failed.

## Execution record

Tested the working tree on 2026-12-07 on an Apple M5 Pro, macOS 27.2.1 (26B131), Xcode 27.2 (27B52), Swift 6.4.2, Node 24.23.0 and pnpm 12.26.0. The repository had no commits or tracked files. Compared all 146 nonignored input files to the scratch copy before replacing this report, with zero byte differences. The ignored 5,330,026-byte F07 fixture also matched. Dependency installation was reused via an independent filesystem copy. Web output, native staged web resources, Swift build products and DerivedData started absent. Application and supplied test sources were used as received.

The commands below ran in `$S` unless a directory is shown. Times are wall seconds measured around the entire process. Scratch retains the raw logs, `record.jsonl` with argument vectors and working directories, `.xcresult` bundles, probe sources, DOCX files and diagnostic PDFs.

```bash
V=/tmp/iv-verify-r2-audit
S="$V/src"
D=/tmp/iv-verify-r2-dd
A="$D/Build/Products/Release/iViewer.app"
Q="$A/Contents/PlugIns/iViewerQuickLook.appex"
X=(xcodebuild -project macOS/iViewer.xcodeproj -scheme iViewer -derivedDataPath "$D")
SIG=(CODE_SIGN_IDENTITY=- CODE_SIGNING_REQUIRED=NO)
DBG=("${X[@]}" -configuration Debug "${SIG[@]}")
P=(xcodebuild -project macOS/iViewer.xcodeproj -scheme iViewer -derivedDataPath "$V/probe-dd" -configuration Debug "${SIG[@]}")
```

| Exact pipeline command | Exit | Seconds | Observation |
|---|---:|---:|---|
| `node scripts/audit-licenses.mjs` | 0 | 1.036 | 423 installed packages, notices for 312 package versions, 60 font files across 20 faces, 0 violations. Prebuild emitted-file count was 0. |
| `scripts/build-web.sh` | 0 | 6.921 | Built and staged both outputs. Build-time audit also checked 19 emitted font files and 61 inline font occurrences. |
| `(cd web-engine && pnpm run typecheck)` | 0 | 0.668 | 0 TypeScript errors |
| `(cd web-engine && pnpm test)` | 0 | 1.029 | Vitest 40/40 in 4 files |
| `(cd web-engine && pnpm run test:e2e)` | 0 | 9.980 | Playwright WebKit 23/23, including L2-01 through L2-13 |
| `(cd macOS/iViewerCore && swift test)` | 0 | 9.492 | SwiftPM XCTest 13/13 |
| `"${DBG[@]}" build` | 0 | 12.115 | Fresh Debug app and extension |
| `"${DBG[@]}" -resultBundlePath "$V/hosted.xcresult" test -only-testing:iViewerTests` | 0 | 13.392 | **18/18**, 15 reader and 3 Quick Look, 0 failed or skipped |
| `"${X[@]}" -configuration Release "${SIG[@]}" build` | 0 | 12.739 | Fresh Release product for each target |
| `scripts/verify-mas-bundle.sh "$A"` | 0 | 1.044 | Both bundles passed strict signature, architecture, offline-resource, notice and privacy checks |
| `codesign -d --entitlements - "$A"` | 0 | 0.010 | 5 true app entitlements |
| `codesign -d --entitlements - "$Q"` | 0 | 0.008 | 1 true extension entitlement |
| `lipo -info "$A/Contents/MacOS/iViewer"` | 0 | 0.009 | x86_64 and arm64 |
| `lipo -info "$Q/Contents/MacOS/iViewerQuickLook"` | 0 | 0.010 | x86_64 and arm64 |
| `plutil -p "$A/Contents/Resources/PrivacyInfo.xcprivacy"` | 0 | 0.009 | Tracking false, empty domains and collected data, 2 accessed API categories |
| `plutil -p "$Q/Contents/Resources/PrivacyInfo.xcprivacy"` | 0 | 0.007 | Tracking false, empty domains, collected data and accessed API types |
| `bash -o pipefail -c 'ioreg -n Root -d1 \| grep IOConsoleLocked'` | 0 | 0.017 | `"IOConsoleLocked" = No` immediately before UI run |
| `"${DBG[@]}" -resultBundlePath "$V/ui.xcresult" test -only-testing:iViewerUITests` | **65** | **263.033** | **8 passed, 3 failed, 0 skipped**, all 11 launched. See DEF-15. |

### Independent checks beyond the supplied suites

| Command | Exit | Seconds | Evidence |
|---|---:|---:|---|
| `(cd "$V/control" && node scripts/audit-licenses.mjs)` | 0 / 1 / 1 / 1 / 1 / 0 | 0.754 / 0.352 / 0.330 / 0.341 / 0.343 / 0.357 | In order, pristine clone, added GPL-only package, changed a real TTF license record, unknown inline font, stale notices and restored clone. `$V/controls.py` sets up each case. Each rejection named the changed input. |
| `(cd "$V" && node probe.cjs)` | 0 | 1.043 | WebKit loaded the Release WebApp resources with a local F09 PNG and captured three real bridge exports. Checked localized DOM and diagram rendering. |
| `(cd "$V" && python3 artifacts.py)` | 0 | 0.813 | Independent XML/PNG inspection, compiled icons, complete license texts and URL scans on both Release resource trees |
| `(cd "$V" && node search.cjs)` | 0 | 1.518 | All 3 trials observed the stale search highlight count in DEF-06. The probe asserts that outcome. |
| `(cd "$V" && swift pixels.swift print-Dark-false.pdf)` | 0 | 0.389 | Rasterized the native background-off PDF on white and counted actual colors |
| `(cd "$V" && swift pixels.swift print-Dark-true.pdf)` | 0 | 0.398 | Dark-theme background-on control |
| `(cd "$V" && swift pixels.swift print-Light-false.pdf)` | 0 | 0.398 | Light-theme background-off control |
| `(cd "$V/supplement" && "${P[@]}" -resultBundlePath "$V/menu-item.xcresult" test -only-testing:iViewerUITests/NavigationProbe)` | 0 | 13.814 | The independent UI probe opened the bundled notices from both Help and Settings by explicitly traversing the toolbar overflow submenu. |
| `(cd "$V/supplement" && "${P[@]}" -resultBundlePath "$V/finder-context.xcresult" test -only-testing:iViewerUITests/NavigationProbe)` | 0 | 26.024 | Exercised the sidebar toggle, copied the PNG path, invoked the row’s Reveal action and verified the requested folder and asset in Finder. |

Additional native probes used a separate scratch Xcode project pointing to the same application sources, separate verifier source files and `$V/probe-dd`. They invoked the actual View menu, Settings and Help controls, sidebar context menu and native print export. The production suite results above come exclusively from the unmodified project. Supplemental diagnostics include unsuccessful Settings navigation attempts, verifier compilation errors and an initial Finder test that selected an identically named menu command. The passing Finder probe selected the row’s menu by its Copy Path sibling. Their individual commands, exits and timings are retained in `$V/record.jsonl`. They do not contribute to the 105 supplied test cases.

## Round 1 → Round 2 closure table

| ID | Round 1 | Round 2 | Evidence and scope |
|---|---|---|---|
| DEF-01 | P0 · Redistribution materials and fonts | **CLOSED** | Both Release resource roots contain the project `LICENSE` (1,077 bytes) and identical `THIRD_PARTY_NOTICES.txt` (454,242 bytes, SHA-256 `15ad46f770ccde37ba389c5905f61b8904c824c16ab2a9c8dadff4701a6bcb78`). The full installed Vega-Lite BSD-3-Clause text and complete SIL OFL 1.1 text each matched inside both files. The negative controls exercised package, font metadata, emitted asset and notice checks. The independent UI probe used Help and then Settings → Permissions & Privacy. Both **View Third-Party Licenses…** actions opened `THIRD_PARTY_NOTICES.txt` in TextEdit. See DEF-15 for the Settings navigation sequence. |
| DEF-02 | P1 · Missing app icon | **CLOSED** | Release `AppIcon.icns` is 56,122 bytes, `Assets.car` is 798,136 bytes, and both `CFBundleIconFile` and `CFBundleIconName` are `AppIcon`. Independently read the PNG headers for all 10 catalog entries. Each matched its 16/32/128/256/512 pt slot at 1× or 2×. |
| DEF-03 | P1 · Granted parent-relative images | **CLOSED** | Hosted `testParentRelativeAssetUsesWorkspaceGrantAndOutsideRequestsReturn403` decoded the in-grant parent-relative PNG at 192 px. Both out-of-grant images had zero natural width and a permission banner appeared. Replaying the denied URL for `../../../etc/passwd` against the actual scheme handler returned **403 and 0 bytes**. The fixture uses a disposable out-of-grant file. |
| DEF-04 | P1 · Cross-tab comment loss | **CLOSED** | The hosted test opened two live native reader windows on one file using independent store instances. Both submitted a comment through the WebKit popover. Both drawers and WebViews showed two notes, and a fresh disk load returned `Comment-1` and `Comment-2`. Deletion propagated to both tabs, then clearing the store emptied both. L3-07 also recovered a review after relaunch and verified the source hash. |
| DEF-05 | P2 · Lightbox skipped deferred diagrams | **CLOSED** | WebKit proved that the second DOT figure, separated by 120 paragraphs, contained zero SVGs before Next. Next displayed `Second` in the Lightbox and hydrated the offscreen figure. |
| DEF-06 | P2 · Active search lost on reload | **REOPENED** | The supplied prose test preserved case, the active index and 3 marks, reporting 2/3. In 3 independent Release WebKit runs on a 540 KB document, deferred Shiki rendering subsequently removed a code match while the reader continued to count and navigate to it. Details below. |
| DEF-07 | P2 · DOCX layout fidelity | **CLOSED** | Independently parsed both F09 packages. All nine cell alignments, four code paragraph borders, native table, equations, paragraph defaults and PNG resolutions matched. A supplemental nested list verified applied list levels and scaled indentation. Measurements below. |
| DEF-08 | P1 · Separator-only presentation | **CLOSED** | A 3-page deck without frontmatter reported `hasSlidev = true` and advanced to `3 / 3`. Independently performed the native **View → Present as Slides** action on another separator-only deck and observed `.slidev`, full-screen window state and `1 / 3` in the DOM. The supplied UI presentation case also passed navigation and Escape on F05. |
| DEF-09 | P2 · Generated Chinese UI | **CLOSED** | Release WebKit emitted `文档元数据` and `drawio — 无法渲染图表 · 查看源码`. The hosted renderer and a separate Release Quick Look run emitted Chinese metadata, diagram guidance and truncation footer. SwiftPM asserted `# 审阅批注` and `## 1. 正文` in generated Markdown. Native copy and export both consume `ReaderTab.review` with the effective language. The extension selects its process locale by default. The GUI language-switch case stopped earlier in Settings. |
| DEF-10 | P2 · Canvas formatting and draw.io disclosure | **CLOSED** | Release WebKit rendered `**Proof** and *reason*` as `Proof and reason`, with `Proof` in a bold SVG `tspan`. Vitest also checked italic, code and link styling. An unsupported shape emitted `部分自定义图形已简化显示 — 查看源码` and a disclosure containing the exact original XML. Hosted XCTest exercised a local `.drawio` image after grant. |
| DEF-11 | P2 · macOS 13.3-only print preference path | **CLOSED** | The native bridge sets `printBackground` independently of the 13.3 API guard. Hosted tests observed both DOM values. WebKit print-media tests observed the header background switch between transparent and colored. This closes the missing minimum-OS stylesheet path. The native dark-theme PDF has a separate output defect, DEF-16. Actual macOS 13.0–13.2 execution remains an L4 check. |
| DEF-12 | P2 · Hosted restoration under `/tmp` | **CLOSED** | `testRelativeLinkAuthorizationHistorySearchAndViewModes` passed with the specified `/tmp/iv-verify-r2-dd`. The restored URL and expected target compare equal after canonicalization. The complete hosted suite passed. |
| DEF-13 | P2 · Symlink splits reading/review identity | **CLOSED** | SwiftPM saved line 5/zoom 150% via an alias, saved a note on the target, and read the same values through both paths. Deleting via the alias removed the target note. A separate test populated the old defaults path and SHA-256 annotation filename, opened the old alias and then read the migrated data through the target. |
| DEF-14 | P2 · Non-Markdown files lack sidebar actions | **CLOSED** | A supplemental UI probe opened a workspace with `Test.md` and `Artwork.png`. The PNG was absent by default and visible after clicking **Show All Files**. Its context menu offered **Reveal in Finder** and **Copy Path**. Copy Path put the correct file path on the system pasteboard. Invoking Reveal from that row opened Finder on the requested workspace, where the probe located the PNG. SwiftPM checked recursive filtering, including hidden entries and `node_modules`. |

`macOS/Shared/ReaderView.swift` is absent. **Zero negative-width SwiftUI warnings** appeared in the hosted log, and `xcresulttool get test-results summary` returned an empty `runtimeWarnings` array for `hosted.xcresult`. The separate UI result recorded one internal thread-priority warning.

## Open findings

| ID | Severity | Observation and release impact |
|---|---|---|
| DEF-06 | P2 · Reopened | With the default 512 KiB threshold, render a 540,174-byte Markdown document containing `CheckCase` in prose and in an offscreen JS fence. Start a case-sensitive search and append another prose match with `updateDocument`. Initially there are three marks, including one in the fence. Scroll the fence into view, wait for Shiki and select Next. All three trials then had **2 visible-DOM marks, 0 code marks and a reported 2/3**. The lower-case spelling was excluded correctly. `reader.ts:89` schedules deferred highlighting and `reader.ts:116` refreshes search during redraw. `code-shiki.ts:31` later replaces the marked `<pre>`. The selected code match loses its highlight and navigation target. |
| DEF-15 | P2 · New, native UI acceptance | L3-02, L3-09 and `testLanguageWelcomeAndShellAlias` all failed at `LaunchTests.swift:70` inside `preferences(_:)`. The 580 pt Settings window opened on General. The closed toolbar exposed only **more toolbar items**. Its **Navigation Tab Bar** submenu contains the five panes. The supplied helper searches the window directly for a named pane. A separate UI probe clicked the overflow, hovered **Navigation Tab Bar**, clicked **Permissions & Privacy** once the submenu became visible, and opened the notices from that pane. This isolates the observed failure to the automation’s navigation on this OS. The three supplied cases still stopped before their downstream assertions, including persistence and revocation. The image grant in L3-02 succeeded before this failure. |
| DEF-16 | P2 · New, PDF output | Use GitHub Dark, disable **Print backgrounds** and export a two-paragraph A4 PDF through `ExportCoordinator.printDocument`. The preference reached the DOM. Rasterizing the actual single-page PDF on white at 2× yielded **250,877 solid `#1e1e1e` pixels**. With backgrounds on, 250,689 pixels were `#0d1117`. A light-theme background-off control had 1,995,511 white pixels out of 2,003,960. Dark mode therefore still prints a substantial dark area with the setting off. `themes/index.ts:51` sets the root color scheme, and `reader.css` makes backgrounds transparent in print. The computed DOM color alone misses the native result. |

## L1 and Release artifact evidence

- **Offline.** Independently scanned 316 Release WebApp files and 2 Quick Look files with web-resource extensions. Classified 297 URL occurrences in the app and 7 in the extension. These were namespace and OOXML relationship identifiers, the Vega schema identifier, and parser diagnostics or documentation. Zero literal external resource-load or CDN matches. WebKit also reopened the standalone export offline with zero HTTP requests. Hosted native tests checked WebKit blocker error 104 and an otherwise readable HTTPS test image shrinking from 192 px to 0 under the app configuration. The main CSP contains `connect-src 'none'`.
- **Sandbox and signatures.** The app’s signed entitlements were `com.apple.security.app-sandbox`, `network.client`, `files.user-selected.read-write`, `files.bookmarks.app-scope` and `print` (all under `com.apple.security`, all true). The extension had only `com.apple.security.app-sandbox`. SwiftPM exercised real-path containment, symlink boundaries, restoration and revocation. Release signatures were ad hoc. The app signature reported hardened runtime. Both plists set macOS 13.0 as the minimum version.
- **Privacy and licenses.** Both manifests declare tracking false, zero tracking domains and zero collected data types. The app lists FileTimestamp reasons `C617.1`, `3B52.1` and UserDefaults reason `CA92.1`. The extension lists zero accessed API categories. The generated notices identify the selected permissive branches and OFL font terms. The audit found zero package violations and zero external SwiftPM dependencies. Store-side privacy answers and distribution-signed archive validation remain external.

## F09 Word and Quick Look evidence

A separate WebKit client called `renderDocument` and `exportRequest` on the built Release resources, saved the returned bytes, and used the fixture PNG from disk. Python verified ZIP integrity and parsed all 17 XML/relationship parts in each DOCX. Both files contained **2 `m:oMath`** with fraction, matrix and n-ary integral structures, **1 `w:tbl`**, and 3 drawing relationships resolving to PNGs. All three rows had cell paragraph `w:jc` values `left/center/right`. The `const days` paragraph had four single `w:pBdr` edges, size 4, color `d0d7de`. In `styles.xml` the paragraph defaults were `after=240`, `line=396`. In `numbering.xml` the configured first-level indent was `left=600`, `hanging=240`. F09 contains no list items, so a separate 150%-zoom nested-list export checked actual levels 0 and 1 and the scaled `left=1800`, `hanging=360` second level.

| Release export | DOCX bytes | Mermaid PNG | Vega-Lite PNG | Local PNG |
|---|---:|---:|---:|---:|
| F09 at 2× | 35,994 | 870 × 130 | 172 × 740 | 384 × 128 |
| F09 at 3× | 47,817 | 1,305 × 195 | 258 × 1,110 | 576 × 192 |

The embedded Quick Look extension registers `PreviewProvider`, three Markdown UTIs and both data-based-preview flags. WebKit exercised static dark-mode HTML with zero external requests. Hosted XCTest measured F01/F03/F06/F07 at 18.12 / 17.84 / 14.85 / 27.46 ms. Independently compiled the production renderer against the Release core object and loaded `quicklook-ssr.js` from the signed embedded extension. Each row below used a new process. Timing covers local file read, decode, JavaScriptCore and HTML generation. Footprint is Darwin’s process-lifetime maximum. Finder presentation and its host costs require separate measurement.

| Release renderer input | Locale | Render ms | HTML bytes | Peak footprint bytes |
|---|---|---:|---:|---:|
| F01 GFM | en | 38.94 | 9,476 | 17,957,464 |
| F03 math | en | 24.35 | 388,359 | 17,908,312 |
| F06 sanitation | en | 22.72 | 6,482 | 17,990,232 |
| F07, truncated at 200 KiB | en | 33.30 | 215,024 | 19,071,624 |
| Oversized metadata + diagram | zh-Hans | 36.60 | 211,113 | 18,334,296 |

The Quick Look compile command was `xcrun swiftc -O -I "$D/Build/Products/Release" "$D/Build/Products/Release/iViewerCore.o" "$S/macOS/iViewerQuickLook/QuickLookRenderer.swift" "$V/main.swift" -o "$V/ql"` (exit 0, 0.637 s). Invocations were `"$V/ql" "$Q" "$file" "$locale"`, using the named fixtures or `$V/zh.md`. All five exited 0, with wall times 0.324 / 0.031 / 0.029 / 0.039 / 0.048 s in table order.

## L3 implementation and execution

Reviewed `macOS/iViewerUITests/LaunchTests.swift` and the fresh `ui.xcresult`. These are the outcomes of the supplied tests, including the point reached by each failing case.

| Case | Result | Assertion coverage |
|---|---|---|
| L3-01 | PASS | Welcome, real Open panel, title, rendered heading, proxy menu and recent file link |
| L3-02 | FAIL | Authorized F04, banner disappeared and decoded image had height >35. Settings pane lookup then failed. Persisted grant and relaunch/revocation assertions were unreached. |
| L3-03 | PASS | Filtered workspace, hidden file exclusion, disclosure, tree navigation, back/forward, Command-click and close/new tab. Hosted test separately clicked a relative document link. |
| L3-04 | PASS | Files/Outline shortcuts, heading selection and native Find/Next counts of 1/4 and 2/4 |
| L3-05 | PASS | Real atomic rename, new text within the 1 s assertion, viewport within 24 px, deletion banner and retained text |
| L3-06 | PASS | Save-sheet DOCX >10 KiB, PDF with pages, physical print sheet and both HTML and plain-text pasteboard types |
| L3-07 | PASS | New comment, restart, restored quote, Markdown copy/save, delete and matching original SHA-256 |
| L3-08 | PASS | System pasteboard to new preview through the shortcut, rendered heading and saved DOCX ZIP |
| L3-09 | FAIL | Granted the folder, opened Settings and failed to find Appearance. Preference changes, restart assertions and revoke were unreached. |
| Language / welcome / alias | FAIL | Opened the document and Settings. Permissions & Privacy lookup failed before shell alias and language assertions. |
| Presentation | PASS | Native presentation on F05, next, previous and Escape back to reader |

## PRD §4 traceability — 8 of 8 modules

All 24 numbered subsections in modules 1–7 and all five Settings panels in module 8 are mapped below. Coverage includes implementation inspection where the acceptance suite has no direct interaction. The open IDs identify the affected claims.

| PRD §4 scope | Independent evidence and disposition |
|---|---|
| **1.1–1.4** · Entry points, grants, tree and navigation | Built plist covers six Markdown extensions and folder viewing. `AppDelegate`, `WindowManager` and `MainWindowView` implement Finder/open-panel/drop routes. L3-01/03 passed recents, native tabs and history. Core and hosted tests passed grant/deny/reload, relative links and bookmarks. DEF-03 and DEF-14 closed. L3-02 GUI relaunch/revoke remains blocked by DEF-15. |
| **2.1–2.6** · GFM, code, math, six diagram engines, Lightbox and raw view | L2-01–05/13 exercised metadata, tables/tasks/alerts, Shiki, valid/error KaTeX, nine figures covering six engines, Lightbox actions, sanitation, empty documents and raw rendering. DEF-05/09/10 verified deferred navigation, localized fallback and formatted Canvas nodes. |
| **3.1–3.4** · Outline, search, live reload and reading state | L2-06/07 and L3-04/05 covered nested headings, scroll spy, search navigation, atomic writes, viewport preservation and retained deleted documents. Core checked 200-entry progress eviction and alias migration. DEF-06 remains open for search inside deferred code. |
| **4.1–4.2** · Themes and typography | L2-08 exercised 22 palettes, four widths, zoom 50–200%, contrast and overflow. Hosted appearance/font checks observed changes in the native WebView. GUI persistence across a Settings restart remains blocked by DEF-15. |
| **5.1–5.3** · Word, print/PDF, standalone HTML, rich text and sharing | L2-09/10, F09 inspection and L3-06 covered editable Word structures, image scaling, save/print panels, offline HTML and rich pasteboard formats. Hosted share-item tests covered file and clipboard sources. DEF-16 affects dark PDF backgrounds. Desktop import fidelity and real sharing delivery remain manual. |
| **6.1–6.2** · Review and presentation | L2-11/12, L3-07, live two-tab hosted checks and actual menu invocation covered re-anchoring, disk persistence, review export, slides, full-screen entry and return. DEF-04/08/13 closed. |
| **7.1–7.3** · Quick Look, clipboard, external editor and terminal alias | Data-based extension registration and bounded renderer exercised above. L3-08 covered clipboard-to-Word. Source inspection verified Finder/editor handoff and copyable `open -a iViewer` alias. Settings UI alias check hit DEF-15. Finder Space-to-first-frame remains an L4 measurement. |
| **8** · General, Appearance, Rendering, Export, Permissions & Privacy | Inspected all five forms and value bindings. Hosted tests covered preferences round-trip, system appearance, fonts, printing and grant changes. Native language/alias and cross-restart preference UI gates failed before their assertions (DEF-15). DEF-16 affects the export preference’s output. |

## External L4 release sign-off

1. Repeat the three failing UI cases on an unlocked desktop after resolving DEF-15. Verify Settings persistence, language/alias and bookmark revocation through the actual controls. This run already exercised all 11 UI cases on an unlocked desktop.
2. Open both F09 documents in Microsoft Word, Pages and LibreOffice Writer. Check editable equations, heading navigation, layout and images at 200%. Inspect PDFs in Preview on A4 and Letter, including backgrounds on the oldest supported macOS.
3. On a clean RC installation, verify the selected Finder Quick Look provider and measure Space-to-visible-frame and peak footprint for F01/F03/F07. Complete physical-disconnect and Instruments checks for launch, idle CPU, memory, tab recovery and large-document interaction.
4. Validate a distribution-signed Universal archive in Organizer, complete the App Privacy declarations, perform the authorized App Store Connect Transporter upload and smoke-test a clean TestFlight install. The local ad-hoc bundle audit does not establish Store approval.

</details>
