import Combine
import SwiftUI
import iViewerCore

@MainActor
final class AppDelegate: NSObject, NSApplicationDelegate, NSMenuDelegate {
    private let manager = WindowManager.shared
    private var settingsWindow: NSWindow?
    private var recent = NSMenu(title: "Open Recent")
    private var subscription: AnyCancellable?
    private var menuLanguage = Preferences.shared.values.language
    private func label(_ key: String) -> String { Preferences.shared.values.localized(key) }
    private var tab: ReaderTab? { manager.current?.readerTab }
    func applicationWillFinishLaunching(_ notification: Notification) {
        NSApp.setActivationPolicy(.regular)
        NSWindow.allowsAutomaticWindowTabbing = true
        installMenus()
        subscription = Preferences.shared.$values.sink { [weak self] values in
            if let self, self.menuLanguage != values.language {
                self.menuLanguage = values.language
                DispatchQueue.main.async {
                    self.installMenus()
                    self.settingsWindow?.title = self.label("Settings")
                    self.manager.windows.forEach { $0.updateDocument() }
                }
            }
            NSApp.appearance =
                values.appearance == "System"
                ? nil : NSAppearance(named: values.appearance == "Dark" ? .darkAqua : .aqua)
            if !values.restoreWindows { WindowSession.clear() }
            for window in self?.manager.windows ?? [] { window.isRestorable = values.restoreWindows }
        }
    }
    func applicationDidFinishLaunching(_ notification: Notification) {
        WindowSession.restore(manager)
        if manager.windows.isEmpty { manager.create() }
        NSApp.activate(ignoringOtherApps: true)
    }
    func application(_ application: NSApplication, open urls: [URL]) { manager.open(urls) }
    func applicationShouldHandleReopen(_ app: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        if !flag { manager.create() }
        return true
    }
    func applicationSupportsSecureRestorableState(_ app: NSApplication) -> Bool { true }
    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        WindowSession.save(manager)
        return .terminateNow
    }
    func applicationWillTerminate(_ notification: Notification) {
        manager.windows.forEach { $0.readerTab.finishReading() }
    }

    @objc private func runItem(_ sender: NSMenuItem) { (sender.representedObject as? (() -> Void))?() }
    private func item(
        _ menu: NSMenu, _ title: String, _ key: String = "", _ mods: NSEvent.ModifierFlags = [.command],
        _ action: @escaping () -> Void
    ) {
        let entry = menu.addItem(withTitle: label(title), action: #selector(runItem(_:)), keyEquivalent: key)
        entry.keyEquivalentModifierMask = mods
        entry.representedObject = action
        entry.target = self
    }
    private func native(_ menu: NSMenu, _ title: String, _ key: String, _ selector: Selector) {
        menu.addItem(withTitle: label(title), action: selector, keyEquivalent: key)
    }
    private func installMenus() {
        let bar = NSMenu()
        func submenu(_ title: String) -> NSMenu {
            let menu = NSMenu(title: label(title))
            let entry = bar.addItem(withTitle: label(title), action: nil, keyEquivalent: "")
            entry.submenu = menu
            return menu
        }
        let app = submenu("iViewer")
        native(app, "About iViewer", "", #selector(NSApplication.orderFrontStandardAboutPanel(_:)))
        app.addItem(.separator())
        item(app, "Settings…", ",") { self.settings() }
        app.addItem(.separator())
        native(app, "Hide iViewer", "h", #selector(NSApplication.hide(_:)))
        native(app, "Quit iViewer", "q", #selector(NSApplication.terminate(_:)))
        let file = submenu("File")
        item(file, "Open File or Folder…", "o") { self.manager.panel() }
        recent = NSMenu(title: label("Open Recent"))
        let recents = file.addItem(withTitle: label("Open Recent"), action: nil, keyEquivalent: "")
        recents.submenu = recent
        recent.delegate = self
        item(file, "Preview from Clipboard", "v", [.command, .shift]) { self.manager.clipboard() }
        item(file, "New Tab", "t") { self.manager.create(after: self.manager.current) }
        native(file, "Close", "w", #selector(NSWindow.performClose(_:)))
        file.addItem(.separator())
        item(file, "Reveal in Finder") {
            if let url = self.tab?.file { NSWorkspace.shared.activateFileViewerSelecting([url]) }
        }
        item(file, "Open in External Editor…") { self.externalEditor() }
        item(file, "Export Word…", "e", [.command, .shift]) {
            if let tab = self.tab { tab.exports.request(.docx, tab: tab) }
        }
        item(file, "Export PDF…") { if let tab = self.tab { tab.exports.printDocument(tab: tab, pdf: true) } }
        item(file, "Export Standalone HTML…") { if let tab = self.tab { tab.exports.request(.html, tab: tab) } }
        item(file, "Print…", "p") { if let tab = self.tab { tab.exports.printDocument(tab: tab, pdf: false) } }
        let edit = submenu("Edit")
        for (title, key, action) in [
            ("Undo", "z", "undo:"), ("Cut", "x", "cut:"), ("Copy", "c", "copy:"), ("Paste", "v", "paste:"),
            ("Select All", "a", "selectAll:"),
        ] { native(edit, title, key, NSSelectorFromString(action)) }
        item(edit, "Copy Rich Text") { if let tab = self.tab { tab.exports.request(.richText, tab: tab) } }
        edit.addItem(.separator())
        item(edit, "Find…", "f") { self.tab?.searchVisible = true }
        item(edit, "Find Next", "g") { self.tab?.search(.next) }
        item(edit, "Find Previous", "g", [.command, .shift]) { self.tab?.search(.prev) }
        let view = submenu("View")
        item(view, "Toggle Sidebar", "s", [.control, .command]) { self.tab?.sidebarVisible.toggle() }
        for (name, key) in [("Files", "1"), ("Outline", "2")] {
            item(view, name, key) {
                self.tab?.sidebar = name
                self.tab?.sidebarVisible = true
            }
        }
        item(view, "Toggle Rendered / Raw", "r", [.command, .shift]) {
            self.tab?.mode = self.tab?.mode == .raw ? .rendered : .raw
        }
        item(view, "Present as Slides") { if let tab = self.tab, tab.document != nil { tab.mode = .slidev } }
        item(view, "Toggle Remark Mode", "m", [.command, .shift]) { self.tab?.remark.toggle() }
        item(view, "Zoom In", "+") { self.tab?.adjustZoom(0.1) }
        item(view, "Zoom Out", "-") { self.tab?.adjustZoom(-0.1) }
        item(view, "Reset Zoom", "0") { self.tab?.adjustZoom(nil) }
        let go = submenu("Go")
        item(go, "Back", "[") { self.tab?.history(true) }
        item(go, "Forward", "]") { self.tab?.history(false) }
        let window = submenu("Window")
        native(window, "Minimize", "m", #selector(NSWindow.performMiniaturize(_:)))
        native(window, "Zoom", "", #selector(NSWindow.performZoom(_:)))
        native(window, "Show Previous Tab", "", #selector(NSWindow.selectPreviousTab(_:)))
        native(window, "Show Next Tab", "", #selector(NSWindow.selectNextTab(_:)))
        native(window, "Move Tab to New Window", "", #selector(NSWindow.moveTabToNewWindow(_:)))
        native(window, "Merge All Windows", "", #selector(NSWindow.mergeAllWindows(_:)))
        let help = submenu("Help")
        item(help, "View Third-Party Licenses…") { Self.viewLicenses() }
        NSApp.helpMenu = help
        NSApp.mainMenu = bar
        NSApp.windowsMenu = window
    }
    func menuNeedsUpdate(_ menu: NSMenu) {
        guard menu === recent else { return }
        menu.removeAllItems()
        for url in NSDocumentController.shared.recentDocumentURLs {
            item(menu, url.lastPathComponent) { self.manager.open([url]) }
        }
        menu.addItem(.separator())
        item(menu, "Clear Menu") { NSDocumentController.shared.clearRecentDocuments(nil) }
    }
    func externalEditor() {
        guard let url = tab?.file else { return }
        let panel = NSOpenPanel()
        panel.allowedContentTypes = [.applicationBundle]
        panel.directoryURL = URL(fileURLWithPath: "/Applications")
        panel.prompt = label("Open in Editor")
        panel.begin { result in
            if result == .OK, let editor = panel.url {
                NSWorkspace.shared.open(
                    [url], withApplicationAt: editor, configuration: NSWorkspace.OpenConfiguration(),
                    completionHandler: nil)
            }
        }
    }
    static func viewLicenses() {
        if let url = Bundle.main.url(forResource: "THIRD_PARTY_NOTICES", withExtension: "txt") { NSWorkspace.shared.open(url) }
    }
    private func settings() {
        if settingsWindow == nil {
            let content = NSHostingView(rootView: SettingsView())
            let window = NSWindow(contentRect: NSRect(origin: .zero, size: content.fittingSize),
                                  styleMask: [.titled, .closable], backing: .buffered, defer: false)
            window.contentView = content
            window.title = label("Settings")
            window.isReleasedWhenClosed = false
            window.tabbingMode = .disallowed
            window.center()
            settingsWindow = window
        }
        settingsWindow?.makeKeyAndOrderFront(nil)
    }
}
