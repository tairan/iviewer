import AppKit
import PDFKit
import Security
import WebKit
import XCTest
import iViewerCore

@testable import iViewer

@MainActor
final class ReaderTests: XCTestCase {
    private func waitFor(_ name: String, timeout: TimeInterval = 15, _ condition: () async throws -> Bool) async throws
    {
        let end = Date().addingTimeInterval(timeout)
        while Date() < end {
            if try await condition() { return }
            try await Task.sleep(nanoseconds: 50_000_000)
        }
        print("Timed out waiting for \(name)")
        throw NSError(
            domain: "ReaderTests", code: 1, userInfo: [NSLocalizedDescriptionKey: "Timed out waiting for \(name)"])
    }
    private func fixture(_ name: String) -> URL {
        Bundle(for: ReaderTests.self).resourceURL!.appendingPathComponent(name)
    }
    private func withReader(notes: AnnotationStore? = nil, _ body: (ReaderTab) async throws -> Void) async throws {
        let suite = "iViewer.tests." + UUID().uuidString
        let defaults = UserDefaults(suiteName: suite)!
        defer { defaults.removePersistentDomain(forName: suite) }
        let support = FileManager.default.temporaryDirectory.appendingPathComponent(suite)
        defer { try? FileManager.default.removeItem(at: support) }
        let tab = ReaderTab(
            vault: SandboxVault(defaults: defaults), preferences: Preferences(defaults: defaults),
            notes: notes ?? AnnotationStore(baseDirectory: support))
        let window = ReaderWindow(tab: tab)
        window.makeKeyAndOrderFront(nil)
        defer { window.close() }
        try await waitFor("ready from \(MarkdownWebViewCoordinator.entry), error \(tab.error ?? "none")") {
            tab.reader.ready
        }
        XCTAssertEqual(tab.reader.webView.url, MarkdownWebViewCoordinator.entry)
        try await body(tab)
    }
    private func dom(_ tab: ReaderTab, _ expression: String) async throws -> Bool {
        try await tab.reader.webView.evaluateJavaScript(expression) as? Bool == true
    }
    func testHostedAppReceivesReadyAndRendersF01F02F03() async throws {
        XCTAssertEqual(Bundle.main.bundleIdentifier, "com.chieworks.iviewer")
        let task = try XCTUnwrap(SecTaskCreateFromSelf(nil))
        for entitlement in ["com.apple.security.app-sandbox", "com.apple.security.network.client"] {
            XCTAssertEqual(SecTaskCopyValueForEntitlement(task, entitlement as CFString, nil) as? Bool, true)
        }
        try await withReader { tab in
            tab.openSelected(fixture("01-gfm-basics.md"))
            try await waitFor("F01 table, task list and Shiki tokens") {
                try await self.dom(
                    tab,
                    "!!(document.querySelector('main table') && document.querySelector('main input[type=checkbox]') && document.querySelector('main .shiki span'))"
                )
            }
            XCTAssertFalse(tab.toc.isEmpty)
            XCTAssertTrue(tab.reader.webView.window === tab.window)
            tab.openSelected(fixture("02-diagrams-all.md"))
            let diagrams = [
                "mermaid", "mermaid", "mermaid", "vega-lite", "graphviz", "graphviz", "drawio", "canvas", "infographic",
                "vega", "drawio", "plantuml", "plantuml", "plantuml", "plantuml", "plantuml", "echarts", "svg",
            ]
            for (index, kind) in diagrams.enumerated() {
                try await waitFor("F02 \(kind) SVG at index \(index)") {
                    try await self.dom(
                        tab,
                        "(() => { const b = document.querySelectorAll('.diagram-block')[\(index)]; b?.scrollIntoView(); const r = b?.querySelector('svg')?.getBoundingClientRect(); return b?.dataset.type === '\(kind)' && r?.width > 0 && r.height > 0 })()"
                    )
                }
            }
            tab.openSelected(fixture("03-math-latex.md"))
            try await waitFor("F03 typeset math and localized error") {
                try await self.dom(
                    tab, "!!(document.querySelector('main .katex') && document.querySelector('main .math-error'))")
            }
        }
    }
    func testF04DeniedThenAuthorizedLocalImagesAndLiveReload() async throws {
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try FileManager.default.copyItem(at: fixture("04-local-assets"), to: folder)
        defer { try? FileManager.default.removeItem(at: folder) }
        try await withReader { tab in
            let file = folder.appendingPathComponent("index.md")
            tab.openSelected(file)
            try await waitFor("folder permission banner") { tab.missingFolder != nil }
            XCTAssertEqual(tab.missingFolder?.standardizedFileURL.path, folder.standardizedFileURL.path)
            try tab.authorize(folder)
            XCTAssertTrue(tab.vault.canAccess(url: folder.appendingPathComponent("images/arch.png")))
            XCTAssertNil(tab.missingFolder)
            try await waitFor("F04 PNG and SVG bytes") {
                try await self.dom(
                    tab,
                    "document.querySelectorAll('main img').length === 2 && [...document.querySelectorAll('main img')].every(i => i.src.startsWith('iviewer-local://') && i.naturalWidth > 0)"
                )
            }
            XCTAssertFalse(tab.vault.canAccess(url: folder.appendingPathComponent("../outside.png")))
            let word = folder.appendingPathComponent("local-images.docx")
            tab.exports.export(.docx, tab: tab, to: word)
            try await waitFor("Word export with local images") { tab.exporting == 0 }
            XCTAssertNil(tab.error)
            XCTAssertTrue(try Data(contentsOf: word).starts(with: [0x50, 0x4b, 0x03, 0x04]))
            let pdf = folder.appendingPathComponent("local-images.pdf")
            tab.preferences.values.export.paperSize = "Letter"
            tab.preferences.values.export.printBackground = false
            tab.applyPreferences()
            try await waitFor("print backgrounds disabled in DOM") {
                try await self.dom(tab, "document.documentElement.dataset.printBackground === 'false'")
            }
            if #available(macOS 13.3, *) { XCTAssertFalse(tab.reader.webView.configuration.preferences.shouldPrintBackgrounds) }
            tab.exports.printDocument(tab: tab, to: pdf)
            try await waitFor("printable PDF") { (CGPDFDocument(pdf as CFURL)?.numberOfPages ?? 0) > 0 }
            tab.preferences.values.export.printBackground = true
            tab.applyPreferences()
            try await waitFor("print backgrounds enabled in DOM") {
                try await self.dom(tab, "document.documentElement.dataset.printBackground === 'true'")
            }
            let page = try XCTUnwrap(CGPDFDocument(pdf as CFURL)?.page(at: 1))
            XCTAssertEqual(page.getBoxRect(.mediaBox).width, 612, accuracy: 1)
            XCTAssertEqual(page.getBoxRect(.mediaBox).height, 792, accuracy: 1)
            try Data("# Atomic replacement".utf8).write(to: file, options: .atomic)
            try await waitFor("atomic save in DOM", timeout: 2) {
                try await self.dom(tab, "document.querySelector('main h1')?.textContent === 'Atomic replacement'")
            }
            try FileManager.default.removeItem(at: file)
            try await waitFor("deletion banner", timeout: 2) { tab.removed }
            let kept = try await dom(tab, "document.querySelector('main h1')?.textContent === 'Atomic replacement'")
            XCTAssertTrue(kept)
        }
    }
    func testParentRelativeAssetUsesWorkspaceGrantAndOutsideRequestsReturn403() async throws {
        let root = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        let workspace = root.appendingPathComponent("workspace/fixtures"), docs = workspace.appendingPathComponent("08-edge-cases")
        try FileManager.default.createDirectory(at: docs, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: root) }
        try FileManager.default.copyItem(at: fixture("04-local-assets"), to: workspace.appendingPathComponent("04-local-assets"))
        let outside = root.appendingPathComponent("etc")
        try FileManager.default.createDirectory(at: outside, withIntermediateDirectories: true)
        for name in ["passwd", "outside.png"] { try FileManager.default.copyItem(at: fixture("04-local-assets/images/arch.png"), to: outside.appendingPathComponent(name)) }
        let file = docs.appendingPathComponent("review.md")
        try "![arch](../04-local-assets/images/arch.png)\n![denied](../../../etc/passwd)\n![outside](../../../etc/outside.png)".write(to: file, atomically: true, encoding: .utf8)
        try await withReader { tab in
            try tab.authorize(workspace)
            tab.openSelected(file)
            try await waitFor("valid parent-relative image and permission banner") {
                guard tab.missingFolder != nil else { return false }
                return try await self.dom(tab, "document.images.length === 3 && document.images[0].naturalWidth === 192 && Array.from(document.images).slice(1).every(i => i.complete && i.naturalWidth === 0)")
            }
            let src = try await tab.reader.webView.evaluateJavaScript("document.images[1].src") as? String
            let request = SchemeProbe(url: try XCTUnwrap(URL(string: XCTUnwrap(src))))
            tab.reader.assets.webView(tab.reader.webView, start: request)
            try await waitFor("native scheme denial") { request.finished }
            XCTAssertEqual(request.status, 403)
            XCTAssertTrue(request.bytes.isEmpty)
        }
    }
    func testLocalDrawioReferenceRequiresFolderGrant() async throws {
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: folder) }
        let file = folder.appendingPathComponent("Diagram.md")
        try Data("![Overview](overview.drawio)".utf8).write(to: file)
        let xml = #"<mxGraphModel><root><mxCell id="1" vertex="1" value="Review" style="shape=custom.example;"><mxGeometry width="100" height="50"/></mxCell></root></mxGraphModel>"#
        try Data(xml.utf8).write(to: folder.appendingPathComponent("overview.drawio"))
        try await withReader { tab in
            tab.openSelected(file)
            tab.preferences.values.language = "zh-Hans"
            try await waitFor("draw.io folder permission") { tab.missingFolder != nil }
            try tab.authorize(folder)
            try await waitFor("draw.io reference rendered as SVG image") {
                try await self.dom(tab, "document.querySelector('main img')?.naturalWidth === 130 && document.querySelector('.diagram-notice summary')?.textContent === '部分自定义图形已简化显示 — 查看源码'")
            }
        }
    }
    func testSchemeHandlersRejectTraversalAndCoalesceFolderRequests() throws {
        let root = fixture("04-local-assets")
        let suite = UUID().uuidString
        let defaults = UserDefaults(suiteName: suite)!
        defer { defaults.removePersistentDomain(forName: suite) }
        let bundle = AppBundleSchemeHandler(root: root)
        XCTAssertThrowsError(try bundle.resource(for: URL(string: "iviewer-app://bundle/%2E%2E/other.md")!))
        let assets = LocalAssetSchemeHandler(vault: SandboxVault(defaults: defaults))
        assets.documentURL = root.appendingPathComponent("index.md")
        var requests: [URL] = []
        assets.missingFolderPermission = { requests.append($0) }
        for name in ["arch.png", "logo.svg"] {
            var url = URLComponents(string: "iviewer-local://asset")!
            url.queryItems = [.init(name: "path", value: root.appendingPathComponent("images/" + name).path)]
            XCTAssertThrowsError(try assets.resource(for: url.url!)) {
                XCTAssertEqual(($0 as? URLError)?.code, .noPermissionsToReadFile)
            }
        }
        XCTAssertEqual(requests.map(\.path), [root.path])
    }
    func testNativeNewTabCommandProxyIconAndSettingsWindow() async throws {
        let manager = WindowManager.shared
        let first = manager.create()
        defer { first.close() }
        first.readerTab.openSelected(fixture("01-gfm-basics.md"))
        XCTAssertEqual(first.representedURL, first.readerTab.file)
        try await waitFor("native reader toolbar") {
            first.toolbar?.items.contains { $0.itemIdentifier.rawValue.contains("Export") } == true
        }
        let menus = try XCTUnwrap(NSApp.mainMenu).items.compactMap(\.submenu)
        let titles = Set(menus.flatMap(\.items).map(\.title))
        for label in ["View Third-Party Licenses…", "Present as Slides"] { XCTAssertTrue(titles.contains(Preferences.shared.values.localized(label))) }
        let newTab = try XCTUnwrap(menus.flatMap(\.items).first { $0.keyEquivalent == "t" })
        let fileMenu = try XCTUnwrap(newTab.menu)
        fileMenu.performActionForItem(at: fileMenu.index(of: newTab))
        let second = try XCTUnwrap(manager.windows.last)
        defer { second.close() }
        XCTAssertFalse(first === second)
        XCTAssertTrue(first.tabbedWindows?.contains(second) == true)
        let settings = try XCTUnwrap(menus.flatMap(\.items).first { $0.keyEquivalent == "," })
        let appMenu = try XCTUnwrap(settings.menu)
        appMenu.performActionForItem(at: appMenu.index(of: settings))
        let panel = try XCTUnwrap(
            NSApp.windows.first { $0.title == Preferences.shared.values.localized("Settings") && $0.isVisible })
        XCTAssertFalse(panel is ReaderWindow)
        XCTAssertTrue(manager.current === second, "Settings should preserve the selected reader as the New Tab target")
        panel.performClose(nil)
    }
    func testRelativeLinkAuthorizationHistorySearchAndViewModes() async throws {
        let root = fixture("04-local-assets")
        try await withReader { tab in
            tab.openSelected(root.appendingPathComponent("index.md"))
            try await waitFor("details link") { try await self.dom(tab, "!!document.querySelector('a[href*=detail]')") }
            _ = try await tab.reader.webView.evaluateJavaScript("document.querySelector('a[href*=detail]').click()")
            try await waitFor("relative link permission") { tab.missingFolder != nil }
            try tab.authorize(root)
            try await waitFor("authorized link to open") { tab.file?.lastPathComponent == "detail.md" }
            XCTAssertEqual(tab.window?.representedURL, tab.file)
            XCTAssertTrue(tab.model.canGoBack)
            tab.history(true)
            try await waitFor("index after Back") {
                try await self.dom(tab, "document.querySelector('main h1')?.textContent === 'Local assets'")
            }
            XCTAssertTrue(tab.model.canGoForward)
            tab.query = "anchor"
            try await waitFor("search matches") { tab.matches.total > 0 }
            tab.closeSearch()
            tab.mode = .raw
            try await waitFor("raw source") {
                try await self.dom(tab, "document.querySelector('main').textContent.includes('# Local assets')")
            }
            tab.mode = .rendered
            tab.preferences.values.appearance = "Dark"
            tab.preferences.values.darkTheme = "dracula"
            try await waitFor("live theme") {
                try await self.dom(tab, "document.documentElement.dataset.theme === 'dracula'")
            }
            tab.history(false)
            XCTAssertEqual(tab.file?.lastPathComponent, "detail.md")
            let snapshot = WindowSession.Tab(try XCTUnwrap(tab.window as? ReaderWindow))
            let reopened = ReaderTab(vault: tab.vault, preferences: tab.preferences)
            snapshot.restore(into: reopened)
            defer { reopened.finishReading() }
            XCTAssertEqual(canonicalDocumentURL(try XCTUnwrap(reopened.file)), canonicalDocumentURL(try XCTUnwrap(tab.file)))
        }
    }
    func testTwoLiveTabsMergeCommentsAndReceiveDeletesAndClear() async throws {
        let support = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: support) }
        let store = AnnotationStore(baseDirectory: support), file = support.appendingPathComponent("Review.md")
        try FileManager.default.createDirectory(at: support, withIntermediateDirectories: true)
        try "# First\n\n## Second".write(to: file, atomically: true, encoding: .utf8)
        try await withReader(notes: store) { first in
            try await withReader(notes: AnnotationStore(baseDirectory: support)) { second in
                for tab in [first, second] {
                    tab.openSelected(file)
                    tab.remark = true
                    try await waitFor("live tab ready for selection") { try await self.dom(tab, "!!document.querySelector('main h2')") }
                }
                for (tab, selector, comment) in [(first, "h1", "Comment-1"), (second, "h2", "Comment-2")] {
                    tab.window?.makeKeyAndOrderFront(nil)
                    let submitted = try await tab.reader.webView.callAsyncJavaScript("""
                        const el = document.querySelector(selector), range = document.createRange();
                        range.selectNodeContents(el); getSelection().removeAllRanges(); getSelection().addRange(range);
                        el.dispatchEvent(new MouseEvent('mouseup', {bubbles:true}));
                        const form = document.querySelector('.comment-popover'); if (form.hidden) return false;
                        form.querySelector('textarea').value = comment; form.requestSubmit();
                        return true;
                        """, arguments: ["selector": selector, "comment": comment], in: nil, contentWorld: .page) as? Bool
                    XCTAssertEqual(submitted, true, "Expected native selection popover for \(comment)")
                }
                let both = ["Comment-1", "Comment-2"]
                for tab in [first, second] {
                    try await waitFor("both comments in drawer and WebKit") {
                        guard tab.annotations.map(\.comment) == both else { return false }
                        return try await self.dom(tab, "document.querySelectorAll('main mark.iv-annotation').length === 2")
                    }
                }
                XCTAssertEqual(try store.load(for: file).map(\.comment).sorted(), both)
                second.reader.send(.annotationAction(.init(id: first.annotations[0].id, remove: true)))
                try await waitFor("delete reaches both tabs") { first.annotations.count == 1 && first.annotations == second.annotations }
                try store.removeAll()
                try await waitFor("clear reaches both tabs") { first.annotations.isEmpty && second.annotations.isEmpty }
            }
        }
    }
    func testNativeReviewDrawerReloadsAndDeletesStoredAnnotation() async throws {
        try await withReader { tab in
            let file = fixture("03-math-latex.md")
            let original = try Data(contentsOf: file)
            tab.openSelected(file)
            tab.remark = true
            try await waitFor("review heading") { try await self.dom(tab, "!!document.querySelector('main h1')") }
            _ = try await tab.reader.webView.callAsyncJavaScript(
                """
                const heading = document.querySelector('main h1');
                const range = document.createRange(); range.selectNodeContents(heading);
                getSelection().removeAllRanges(); getSelection().addRange(range);
                heading.dispatchEvent(new MouseEvent('mouseup', {bubbles:true}));
                const form = document.querySelector('.comment-popover'); form.querySelector('textarea').value = 'Verify notation'; form.requestSubmit();
                return true;
                """, arguments: [:], in: nil, contentWorld: .page)
            try await waitFor("annotation in native inspector") { tab.annotations.count == 1 }
            XCTAssertTrue(tab.review.contains("Verify notation"))
            let note = try XCTUnwrap(tab.annotations.first)
            tab.clipboard("# Another document")
            tab.openSelected(file)
            XCTAssertEqual(tab.annotations.first?.id, note.id)
            try await waitFor("restored annotation mark") {
                try await self.dom(tab, "!!document.querySelector('main mark.iv-annotation')")
            }
            tab.reader.send(.annotationAction(.init(id: note.id, remove: true)))
            try await waitFor("deleted annotation") { tab.annotations.isEmpty }
            XCTAssertEqual(try Data(contentsOf: file), original)
        }
    }
    func testClipboardDocumentExportsThroughChunkedBridge() async throws {
        try await withReader { tab in
            let text = String(repeating: "Review text. ", count: 180_000) + "End of review."
            tab.clipboard("# Clipboard export\n\n" + text)
            try await waitFor("clipboard heading") {
                try await self.dom(tab, "document.querySelector('main h1')?.textContent === 'Clipboard export'")
            }
            let url = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + ".html")
            defer { try? FileManager.default.removeItem(at: url) }
            tab.exports.export(.html, tab: tab, to: url)
            try await waitFor("chunked HTML export") { tab.exporting == 0 }
            XCTAssertNil(tab.error)
            let html = try String(contentsOf: url, encoding: .utf8)
            XCTAssertGreaterThan(html.utf8.count, 2 * 1024 * 1024)
            XCTAssertTrue(html.contains(text))
        }
    }
    func testOfflineContentRuleBlocksHTTPS() async throws {
        try await withReader { tab in
            // Isolate the installed engine rule from CSP and the navigation delegate.
            let probe = WKWebView(frame: .zero, configuration: tab.reader.webView.configuration)
            let delegate = BlockProbe()
            probe.navigationDelegate = delegate
            probe.load(URLRequest(url: URL(string: "https://127.0.0.1:49151/offline-probe")!))
            try await waitFor("content blocker rejection") { delegate.error != nil }
            XCTAssertEqual(delegate.error?.domain, "WebKitErrorDomain")
            XCTAssertEqual(
                delegate.error?.code, 104,
                "Expected WebKit's content blocker error, got \(String(describing: delegate.error))")
        }
    }
    func testOfflineRuleBlocksAnOtherwiseReadableHTTPSImage() async throws {
        // The archive supplies the HTTPS response locally, including in the control
        // view. DNS, TLS, reachability and the reader CSP cannot mask a missing rule.
        let image = "https://127.0.0.1:49151/diagram.png"
        let png = try Data(contentsOf: fixture("04-local-assets/images/arch.png"))
        let main: [String: Any] = [
            "WebResourceURL": "file:///offline-test.html", "WebResourceFrameName": "",
            "WebResourceMIMEType": "text/html", "WebResourceTextEncodingName": "UTF-8",
            "WebResourceData": Data("<img src='\(image)'>".utf8),
        ]
        let resource: [String: Any] = [
            "WebResourceURL": image, "WebResourceMIMEType": "image/png", "WebResourceData": png,
        ]
        let data = try PropertyListSerialization.data(
            fromPropertyList: ["WebMainResource": main, "WebSubresources": [resource]], format: .binary, options: 0)
        try await withReader { tab in
            for (config, width) in [(WKWebViewConfiguration(), 192), (tab.reader.webView.configuration, 0)] {
                let probe = WKWebView(frame: .zero, configuration: config)
                probe.load(
                    data, mimeType: "application/x-webarchive", characterEncodingName: "UTF-8",
                    baseURL: FileManager.default.temporaryDirectory)
                try await waitFor("archived image load, expected width \(width)", timeout: 3) {
                    try await probe.evaluateJavaScript(
                        "document.readyState === 'complete' && document.images.length === 1 && document.images[0].complete"
                    ) as? Bool == true
                }
                let actual = try await probe.evaluateJavaScript("document.images[0].naturalWidth") as? Int
                XCTAssertEqual(actual, width)
            }
        }
    }
    func testDarkThemePDFHonorsPrintBackgrounds() async throws {
        try await withReader { tab in
            tab.preferences.values.appearance = "Dark"
            tab.preferences.values.darkTheme = "github-dark"
            tab.clipboard("# Print sample\n\nA paragraph of text.\n\n```js\nconst value = 1;\n```")
            let view = tab.reader.webView
            view.appearance = NSAppearance(named: .darkAqua)
            for backgrounds in [false, true] {
                tab.preferences.values.export.printBackground = backgrounds
                tab.applyPreferences()
                try await waitFor("GitHub Dark print sample with backgrounds \(backgrounds)") {
                    try await self.dom(tab, "document.documentElement.dataset.theme === 'github-dark' && document.documentElement.dataset.printBackground === '\(backgrounds)' && !!document.querySelector('pre.shiki')")
                }
                let url = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + ".pdf")
                defer { try? FileManager.default.removeItem(at: url) }
                tab.exports.printDocument(tab: tab, to: url)
                try await waitFor("PDF export") { FileManager.default.fileExists(atPath: url.path) && tab.exporting == 0 }
                XCTAssertEqual(view.appearance?.name, .darkAqua)
                if #available(macOS 13.3, *) { XCTAssertEqual(view.configuration.preferences.shouldPrintBackgrounds, backgrounds) }

                let document = try XCTUnwrap(PDFDocument(url: url))
                XCTAssertEqual(document.pageCount, 1)
                let page = try XCTUnwrap(document.page(at: 0))
                let bounds = page.bounds(for: .mediaBox)
                let width = Int(bounds.width * 2), height = Int(bounds.height * 2)
                let context = try XCTUnwrap(CGContext(data: nil, width: width, height: height, bitsPerComponent: 8,
                    bytesPerRow: width * 4, space: CGColorSpace(name: CGColorSpace.sRGB)!,
                    bitmapInfo: CGBitmapInfo.byteOrder32Big.rawValue | CGImageAlphaInfo.noneSkipLast.rawValue))
                context.scaleBy(x: 2, y: 2)
                context.setFillColor(CGColor(gray: 1, alpha: 1))
                context.fill(bounds)
                page.draw(with: .mediaBox, to: context)
                let bytes = try XCTUnwrap(context.data).assumingMemoryBound(to: UInt8.self)
                var white = 0, webKitCanvas = 0, themeCanvas = 0, ink = 0
                for offset in stride(from: 0, to: width * height * 4, by: 4) {
                    switch (bytes[offset], bytes[offset + 1], bytes[offset + 2]) {
                    case (255, 255, 255): white += 1
                    case (30, 30, 30): webKitCanvas += 1
                    case (13, 17, 23): themeCanvas += 1
                    case (17, 24, 39): ink += 1
                    default: break
                    }
                }
                print("GitHub Dark PDF backgrounds=\(backgrounds): \(width * height) pixels, \(white) white, \(webKitCanvas) #1e1e1e, \(themeCanvas) #0d1117, \(ink) #111827")
                if backgrounds {
                    XCTAssertGreaterThan(themeCanvas, width * height / 20)
                } else {
                    XCTAssertGreaterThan(Double(white) / Double(width * height), 0.90)
                    XCTAssertEqual(webKitCanvas, 0)
                    XCTAssertEqual(themeCanvas, 0)
                    XCTAssertGreaterThan(ink, 0)
                }
            }
        }
    }
    func testPrintShowsNativeSheet() async throws {
        try await withReader { tab in
            tab.clipboard("# Printable document")
            try await waitFor("printable document heading") { try await self.dom(tab, "!!document.querySelector('main h1')") }
            let window = try XCTUnwrap(tab.window), view = tab.reader.webView
            view.appearance = NSAppearance(named: .darkAqua)
            tab.preferences.values.export.printBackground = false
            tab.applyPreferences()
            tab.exports.printDocument(tab: tab, pdf: false)
            try await waitFor("native print sheet") { window.attachedSheet != nil }
            let sheet = try XCTUnwrap(window.attachedSheet)
            XCTAssertEqual(view.appearance?.name, .aqua)
            window.endSheet(sheet, returnCode: .cancel)
            try await waitFor("reader appearance after cancelling print") { view.appearance?.name == .darkAqua }
        }
    }
    func testShareItemsAppearanceAndCustomFonts() async throws {
        try await withReader { tab in
            let file = fixture("01-gfm-basics.md")
            tab.openSelected(file)
            var shared: URL?
            tab.exports.shareItem(tab: tab) { shared = $0 }
            XCTAssertEqual(shared, file)
            let font = try XCTUnwrap(NSFontManager.shared.availableFontFamilies.sorted().first)
            tab.preferences.values.render.bodyFont = font
            tab.preferences.values.render.chineseFont = font
            tab.preferences.values.render.codeFont = font
            tab.preferences.values.lightTheme = "tech-spec"
            tab.preferences.values.darkTheme = "dracula"
            for (appearance, theme) in [(NSAppearance.Name.aqua, "tech-spec"), (.darkAqua, "dracula")] {
                tab.window?.appearance = NSAppearance(named: appearance)
                try await waitFor("effective appearance and fonts") {
                    try await tab.reader.webView.callAsyncJavaScript("""
                        const css = getComputedStyle(document.documentElement);
                        return document.documentElement.dataset.theme === theme && ['sans','cjk','mono'].every(k => css.getPropertyValue('--iv-font-' + k).trim() === font);
                        """, arguments: ["theme": theme, "font": font], in: nil, contentWorld: .page) as? Bool == true
                }
            }
            tab.clipboard("# Shared clipboard document")
            shared = nil
            tab.exports.shareItem(tab: tab) { shared = $0 }
            try await waitFor("clipboard HTML share item") { shared != nil }
            let url = try XCTUnwrap(shared)
            defer { try? FileManager.default.removeItem(at: url.deletingLastPathComponent()) }
            XCTAssertEqual(url.pathExtension, "html")
            XCTAssertTrue(try String(contentsOf: url, encoding: .utf8).contains("Shared clipboard document"))
        }
    }
    func testPreferencesRoundTripAndSystemThemeResolution() {
        let suite = UUID().uuidString
        let defaults = UserDefaults(suiteName: suite)!
        defer { defaults.removePersistentDomain(forName: suite) }
        let prefs = Preferences(defaults: defaults)
        prefs.values.darkTheme = "dracula"
        prefs.values.render.contentWidth = nil
        prefs.values.export.imageScale = 3
        let restored = Preferences(defaults: defaults).values
        XCTAssertEqual(restored, prefs.values)
        XCTAssertEqual(restored.resolved(dark: true, zoom: 1.5).theme, "dracula")
        XCTAssertEqual(restored.resolved(dark: false, zoom: nil).theme, "github-light")
    }
}
@MainActor
private final class SchemeProbe: NSObject, WKURLSchemeTask {
    let request: URLRequest
    var status: Int?, bytes = Data(), finished = false
    init(url: URL) { request = URLRequest(url: url) }
    func didReceive(_ response: URLResponse) { status = (response as? HTTPURLResponse)?.statusCode }
    func didReceive(_ data: Data) { bytes.append(data) }
    func didFinish() { finished = true }
    func didFailWithError(_ error: Error) { finished = true }
}
private final class BlockProbe: NSObject, WKNavigationDelegate {
    var error: NSError?
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        self.error = error as NSError
    }
}
