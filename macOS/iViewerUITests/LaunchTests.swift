import AppKit
import CryptoKit
import UniformTypeIdentifiers
import XCTest

@MainActor
final class LaunchTests: XCTestCase {
    private var app: XCUIApplication!
    private var work: URL!
    private var fixtures: URL { Bundle(for: Self.self).resourceURL!.appendingPathComponent("fixtures") }
    private var web: XCUIElement { app.webViews.firstMatch }
    private var settings: XCUIElement { app.windows["Settings"] }

    override func setUpWithError() throws {
        continueAfterFailure = false
        work = FileManager.default.temporaryDirectory.appendingPathComponent("iViewer-\(UUID().uuidString)", isDirectory: true)
        try FileManager.default.createDirectory(at: work, withIntermediateDirectories: true)
        app = XCUIApplication()
        app.launchArguments = ["-AppleLanguages", "(en)", "-ApplePersistenceIgnoreState", "YES"]
        app.launchEnvironment["IVIEWER_TEST_SESSION"] = UUID().uuidString
        app.launch()
    }
    override func tearDownWithError() throws {
        if testRun?.hasSucceeded == false { add(XCTAttachment(string: app.debugDescription)) }
        app.terminate()
        try FileManager.default.removeItem(at: work)
    }
    private func visible(_ element: XCUIElement, file: StaticString = #filePath, line: UInt = #line) {
        XCTAssertTrue(element.waitForExistence(timeout: 8), "Missing \(element)\n\(app.debugDescription)", file: file, line: line)
    }
    private func containing(_ text: String, in root: XCUIElement, type: XCUIElement.ElementType = .staticText) -> XCUIElement {
        root.descendants(matching: type).matching(NSPredicate(format: "value CONTAINS %@ OR label CONTAINS %@ OR title CONTAINS %@", text, text, text)).firstMatch
    }
    private func fixture(_ name: String) throws -> URL {
        let url = work.appendingPathComponent(name)
        try FileManager.default.copyItem(at: fixtures.appendingPathComponent(name), to: url)
        return url
    }
    private func paste(_ text: String) {
        NSPasteboard.general.clearContents()
        NSPasteboard.general.setString(text, forType: .string)
        app.typeKey("v", modifierFlags: .command)
    }
    private func goTo(_ url: URL) {
        app.typeKey("g", modifierFlags: [.command, .shift])
        paste(url.path)
        app.typeKey(.return, modifierFlags: [])
    }
    private func open(_ url: URL) {
        panelOpen(url)
        visible(app.windows[url.lastPathComponent])
    }
    private func panelOpen(_ url: URL) {
        app.typeKey("o", modifierFlags: .command)
        visible(app.windows["open-panel"])
        goTo(url)
        app.typeKey(.return, modifierFlags: [])
    }
    private func relaunch() {
        app.typeKey("q", modifierFlags: .command)
        XCTAssertTrue(app.wait(for: .notRunning, timeout: 6))
        app.launch()
    }
    private func menu(_ name: String, _ item: String) {
        app.menuBars.menuBarItems[name].click()
        app.menuItems[item].firstMatch.click()
    }
    private func preferences(_ tab: String) {
        if !settings.exists { app.typeKey(",", modifierFlags: .command) }
        let control = settings.descendants(matching: .any)["settings-tab-" + tab].firstMatch
        visible(control)
        XCTAssertTrue(control.isHittable)
        control.click()
    }
    private func popup(_ label: String, choose choice: String) {
        let control = settings.popUpButtons[label].firstMatch
        visible(control)
        control.click()
        app.menuItems[choice].firstMatch.click()
    }
    private var authorize: XCUIElement { app.buttons["Authorize Folder…"].firstMatch }
    private func grant() {
        visible(authorize)
        authorize.click()
        let approve = app.buttons["Authorize Folder"].firstMatch
        visible(approve)
        approve.click()
        XCTAssertTrue(authorize.waitForNonExistence(timeout: 6))
    }
    private func revoke(_ folder: URL) {
        preferences("permissions")
        let row = containing(folder.path, in: settings)
        visible(row)
        row.click()
        settings.buttons["Revoke Folder"].click()
        XCTAssertTrue(row.waitForNonExistence(timeout: 4))
        settings.buttons[XCUIIdentifierCloseWindow].click()
    }
    private func saveAs(_ name: String) throws -> URL {
        let save = app.buttons["Save"].firstMatch
        visible(save)
        // The system save sheet initially focuses the proposed filename. Choose
        // the destination directory using the standard Go to Folder shortcut.
        goTo(work)
        save.click()
        let url = work.appendingPathComponent(name)
        let ready = XCTNSPredicateExpectation(predicate: NSPredicate { _, _ in
            (try? url.resourceValues(forKeys: [.fileSizeKey]).fileSize ?? 0) ?? 0 > 0
        }, object: nil)
        XCTAssertEqual(XCTWaiter.wait(for: [ready], timeout: 12), .completed, "Missing \(url.path)\n\(app.debugDescription)")
        return url
    }
    func testL3_01WelcomeOpenAndRecent() throws {
        visible(app.links["Open File…"].firstMatch)
        let file = try fixture("01-gfm-basics.md")
        panelOpen(file)
        let window = app.windows[file.lastPathComponent]
        visible(window)
        visible(containing("Editorial handbook", in: web))
        let title = window.staticTexts[file.lastPathComponent]
        XCUIElement.perform(withKeyModifiers: .command) { title.click() }
        visible(app.menuItems[work.lastPathComponent].firstMatch)
        app.typeKey(.escape, modifierFlags: [])
        app.typeKey("t", modifierFlags: .command)
        visible(app.links[file.lastPathComponent].firstMatch)
    }
    func testL3_02AuthorizePersistAndRevoke() throws {
        let folder = try fixture("04-local-assets")
        open(folder.appendingPathComponent("index.md"))
        grant()
        let image = web.images["Document pipeline"].firstMatch
        visible(image)
        XCTAssertGreaterThan(image.frame.height, 35)
        preferences("permissions")
        visible(containing(folder.path, in: settings))
        settings.buttons[XCUIIdentifierCloseWindow].click()
        relaunch()
        visible(image)
        XCTAssertGreaterThan(image.frame.height, 35)
        XCTAssertFalse(authorize.exists)
        revoke(folder)
        visible(authorize)
    }
    func testL3_03WorkspaceHistoryAndTabs() throws {
        let folder = try fixture("04-local-assets")
        try Data().write(to: folder.appendingPathComponent(".hidden.md"))
        app.links["Open Folder…"].firstMatch.click()
        visible(app.windows["open-panel"])
        goTo(folder)
        app.windows["open-panel"].buttons["Open"].click()
        let index = app.buttons["index.md"].firstMatch
        visible(index)
        XCTAssertFalse(app.buttons[".hidden.md"].exists)
        let folders = app.outlines.firstMatch.disclosureTriangles
        XCTAssertEqual(folders.count, 2)
        folders.element(boundBy: 1).click()
        visible(app.buttons["detail.md"].firstMatch)
        index.click()
        visible(web.links["details"].firstMatch)
        app.buttons["detail.md"].firstMatch.click()
        visible(app.windows["detail.md"])
        app.typeKey("[", modifierFlags: .command)
        visible(app.windows["index.md"])
        app.typeKey("]", modifierFlags: .command)
        visible(app.windows["detail.md"])
        XCUIElement.perform(withKeyModifiers: .command) { index.click() }
        visible(app.windows["index.md"])
        app.typeKey("w", modifierFlags: .command)
        visible(app.windows["detail.md"])
        app.typeKey("t", modifierFlags: .command)
        visible(app.links["Open File…"].firstMatch)
        app.typeKey("w", modifierFlags: .command)
        visible(app.windows["detail.md"])
    }
    func testL3_04OutlineAndSearch() throws {
        open(try fixture("01-gfm-basics.md"))
        visible(containing("Editorial handbook", in: web))
        app.typeKey("1", modifierFlags: .command)
        app.typeKey("2", modifierFlags: .command)
        let heading = app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Editorial handbook' OR title BEGINSWITH 'Editorial handbook' ")).firstMatch
        visible(heading)
        heading.click()
        app.typeKey("f", modifierFlags: .command)
        let field = app.textFields["Find in document"].firstMatch
        visible(field)
        field.typeText("edition")
        visible(containing("1 / 4", in: app))
        app.typeKey("g", modifierFlags: .command)
        visible(containing("2 / 4", in: app))
    }
    func testL3_05AtomicSavePreservesViewportAndDeletedFile() throws {
        let file = work.appendingPathComponent("Reload.md")
        let source = (1...90).map { "## Section \($0)\n\nParagraph \($0)." }.joined(separator: "\n\n")
        try Data(source.utf8).write(to: file)
        open(file)
        app.typeKey("2", modifierFlags: .command)
        let mid = app.buttons["Section 45"].firstMatch
        visible(mid)
        mid.click()
        let anchor = containing("Paragraph 45.", in: web)
        let viewport = app.windows[file.lastPathComponent].frame
        let settled = XCTNSPredicateExpectation(predicate: NSPredicate { _, _ in viewport.contains(anchor.frame) }, object: nil)
        XCTAssertEqual(XCTWaiter.wait(for: [settled], timeout: 5), .completed)
        let y = anchor.frame.midY
        let replacement = work.appendingPathComponent("draft.tmp")
        try Data(source.replacingOccurrences(of: "Paragraph 45.", with: "Updated paragraph.").utf8).write(to: replacement)
        XCTAssertEqual(rename(replacement.path, file.path), 0)
        let updated = containing("Updated paragraph.", in: web)
        XCTAssertTrue(updated.waitForExistence(timeout: 1))
        XCTAssertEqual(updated.frame.midY, y, accuracy: 24)
        try FileManager.default.removeItem(at: file)
        visible(containing("This file was moved or deleted", in: app))
        visible(updated)
    }
    func testL3_06WordPDFAndRichText() throws {
        open(try fixture("01-gfm-basics.md"))
        visible(containing("Editorial handbook", in: web))
        app.typeKey("e", modifierFlags: [.command, .shift])
        let word = try Data(contentsOf: saveAs("01-gfm-basics.docx"))
        XCTAssertGreaterThan(word.count, 10_240)
        XCTAssertTrue(word.starts(with: [0x50, 0x4b, 3, 4]))
        visible(app.buttons["Reveal in Finder"].firstMatch)
        menu("File", "Export PDF…")
        let pdf = try saveAs("01-gfm-basics.pdf")
        XCTAssertGreaterThan(try XCTUnwrap(CGPDFDocument(pdf as CFURL)).numberOfPages, 0)
        app.typeKey("p", modifierFlags: .command)
        let cancel = app.buttons["Cancel"].firstMatch
        visible(cancel)
        visible(app.buttons["Print"].firstMatch)
        cancel.click()
        NSPasteboard.general.clearContents()
        menu("Edit", "Copy Rich Text")
        let copied = XCTNSPredicateExpectation(predicate: NSPredicate { _, _ in NSPasteboard.general.string(forType: .html)?.contains("<table") == true }, object: nil)
        XCTAssertEqual(XCTWaiter.wait(for: [copied], timeout: 5), .completed)
        XCTAssertTrue(NSPasteboard.general.string(forType: .string)?.contains("Editorial handbook") == true)
    }
    func testL3_07RemarkRestorationAndReview() throws {
        let file = try fixture("01-gfm-basics.md")
        let hash = SHA256.hash(data: try Data(contentsOf: file))
        open(file)
        app.typeKey("m", modifierFlags: [.command, .shift])
        let target = containing("Drafts", in: web)
        visible(target)
        target.doubleClick()
        let input = web.textViews["Comment"].firstMatch
        visible(input)
        input.click()
        input.typeText("Check wording")
        web.buttons["Add Comment"].click()
        visible(app.links["Drafts"].firstMatch)
        relaunch()
        visible(containing("Drafts", in: web))
        app.typeKey("m", modifierFlags: [.command, .shift])
        let quote = app.links["Drafts"].firstMatch
        visible(quote)
        quote.click()
        app.buttons["Copy Review Markdown"].click()
        let review = try XCTUnwrap(NSPasteboard.general.string(forType: .string))
        XCTAssertTrue(review.contains("> Drafts")); XCTAssertTrue(review.contains("Check wording"))
        app.buttons["Export Review Markdown…"].click()
        XCTAssertEqual(try String(contentsOf: saveAs("Review.md"), encoding: .utf8), review)
        app.links["Delete"].firstMatch.click()
        XCTAssertTrue(quote.waitForNonExistence(timeout: 5))
        XCTAssertEqual(SHA256.hash(data: try Data(contentsOf: file)), hash)
    }
    func testL3_08ClipboardWordExport() throws {
        NSPasteboard.general.clearContents()
        NSPasteboard.general.setString("# Clipboard heading\n\nClipboard body", forType: .string)
        app.typeKey("v", modifierFlags: [.command, .shift])
        visible(app.windows["Clipboard Preview"])
        visible(containing("Clipboard heading", in: web))
        app.typeKey("e", modifierFlags: [.command, .shift])
        XCTAssertTrue(try Data(contentsOf: saveAs("Clipboard Preview.docx")).starts(with: [0x50, 0x4b, 3, 4]))
    }
    func testPresentationReturnsToReader() throws {
        open(try fixture("05-slidev-deck.md"))
        let present = app.buttons["Present"].firstMatch
        visible(present)
        present.click()
        visible(containing("1 / 5", in: web))
        app.typeKey(.rightArrow, modifierFlags: [])
        visible(containing("2 / 5", in: web))
        app.typeKey(.leftArrow, modifierFlags: [])
        visible(containing("1 / 5", in: web))
        app.typeKey(.escape, modifierFlags: [])
        XCTAssertTrue(containing("1 / 5", in: web).waitForNonExistence(timeout: 5))
        visible(present)
    }
    func testLanguageWelcomeAndShellAlias() throws {
        open(try fixture("01-gfm-basics.md"))
        let notices = "View Third-Party Licenses…"
        let viewerURL = try XCTUnwrap(NSWorkspace.shared.urlForApplication(toOpen: .plainText))
        let viewer = XCUIApplication(bundleIdentifier: try XCTUnwrap(Bundle(url: viewerURL)?.bundleIdentifier))
        func verifyNoticesOpened() {
            XCTAssertTrue(viewer.wait(for: .runningForeground, timeout: 5))
            let noticeWindow = viewer.windows.matching(NSPredicate(format: "title CONTAINS %@", "THIRD_PARTY_NOTICES")).firstMatch
            visible(noticeWindow)
            app.activate()
        }
        menu("Help", notices)
        verifyNoticesOpened()
        preferences("permissions")
        settings.buttons[notices].click()
        verifyNoticesOpened()
        settings.buttons["Copy Shell Alias"].click()
        XCTAssertEqual(NSPasteboard.general.string(forType: .string), "alias iviewer='open -a iViewer'")
        preferences("general")
        popup("Startup", choose: "Show Welcome")
        popup("Language", choose: "简体中文")
        let chinese = app.windows["设置"]
        visible(chinese)
        visible(app.menuBars.menuBarItems["文件"].firstMatch)
        chinese.buttons[XCUIIdentifierCloseWindow].click()
        visible(containing("文档元数据", in: web))
        relaunch()
        visible(app.links["打开文件…"].firstMatch)
        XCTAssertFalse(app.webViews.firstMatch.exists)
        visible(app.radioButtons["大纲"].firstMatch)
    }
    func testL3_09PreferencePersistenceAndRevocation() throws {
        let folder = try fixture("04-local-assets")
        open(folder.appendingPathComponent("index.md"))
        grant()
        preferences("appearance")
        popup("Light theme", choose: "tech-spec")
        popup("Content width", choose: "Wide · 1080 px")
        preferences("rendering")
        settings.switches["LineNumbers"].click()
        preferences("export")
        popup("Word diagram resolution", choose: "High (3×)")
        settings.buttons[XCUIIdentifierCloseWindow].click()
        relaunch()
        preferences("appearance")
        XCTAssertEqual(settings.popUpButtons["Light theme"].value as? String, "tech-spec")
        XCTAssertEqual(settings.popUpButtons["Content width"].value as? String, "Wide · 1080 px")
        preferences("rendering")
        XCTAssertEqual(settings.switches["LineNumbers"].value as? Int, 1)
        preferences("export")
        XCTAssertEqual(settings.popUpButtons["Word diagram resolution"].value as? String, "High (3×)")
        revoke(folder)
        visible(authorize)
    }
}
