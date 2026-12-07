import SwiftUI
import UniformTypeIdentifiers
import iViewerCore

@MainActor
final class ReaderWindow: NSWindow, NSWindowDelegate {
    let readerTab: ReaderTab
    init(tab: ReaderTab) {
        self.readerTab = tab
        super.init(
            contentRect: .init(x: 0, y: 0, width: 1100, height: 760),
            styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView], backing: .buffered,
            defer: false)
        isReleasedWhenClosed = false
        tabbingIdentifier = "iViewer.Documents"
        tabbingMode = .preferred
        identifier = .init(UUID().uuidString)
        restorationClass = WindowManager.self
        isRestorable = tab.preferences.values.restoreWindows
        toolbarStyle = .unified
        delegate = self
        tab.window = self
        tab.changed = { [weak self] in self?.updateDocument() }
        let host = NSHostingController(rootView: MainWindowView(tab: tab))
        host.sizingOptions = []
        contentViewController = host
        contentMinSize = .init(width: 640, height: 420)
        setContentSize(.init(width: 1100, height: 760))
        updateDocument()
        center()
    }
    func updateDocument() {
        title = readerTab.title
        representedURL = readerTab.file ?? readerTab.tree?.url
        invalidateRestorableState()
    }
    override func newWindowForTab(_ sender: Any?) { _ = WindowManager.shared.create(after: self) }
    func windowDidBecomeKey(_ notification: Notification) { WindowManager.shared.activated(self) }
    func windowDidBecomeMain(_ notification: Notification) { WindowManager.shared.activated(self) }
    func windowDidExitFullScreen(_ notification: Notification) {
        if readerTab.mode == .slidev { readerTab.mode = .rendered }
    }
    func windowWillClose(_ notification: Notification) {
        readerTab.finishReading()
        WindowManager.shared.closed(self)
    }
    func window(_ window: NSWindow, willEncodeRestorableState state: NSCoder) {
        guard readerTab.preferences.values.restoreWindows else { return }
        if let data = try? JSONEncoder().encode(WindowSession.Tab(self)) { state.encode(data as NSData, forKey: "tab") }
    }
}

@MainActor
final class WindowManager: NSObject, NSWindowRestoration {
    static let shared = WindowManager()
    let vault = SandboxVault(defaults: Preferences.shared.defaults)
    private(set) var windows: [ReaderWindow] = []
    private weak var activeWindow: ReaderWindow?
    var current: ReaderWindow? {
        if let key = NSApp.keyWindow as? ReaderWindow { return key }
        if let main = NSApp.mainWindow as? ReaderWindow { return main }
        if let active = activeWindow, windows.contains(where: { $0 === active }) { return active }
        return NSApp.orderedWindows.compactMap { $0 as? ReaderWindow }.first ?? windows.last
    }
    fileprivate func activated(_ window: ReaderWindow) {
        if windows.contains(where: { $0 === window }) { activeWindow = window }
    }
    private func present(_ window: ReaderWindow) {
        window.makeKeyAndOrderFront(nil)
        activated(window)
    }
    @discardableResult func create(after parent: ReaderWindow? = nil, show: Bool = true) -> ReaderWindow {
        let tab = ReaderTab(vault: vault)
        let window = ReaderWindow(tab: tab)
        windows.append(window)
        tab.openTab = { [weak window] url, slug in
            let next = self.create(after: window)
            if let root = window?.readerTab.tree?.url { try? next.readerTab.showFolder(root) }
            if self.vault.canAccess(url: url) {
                next.readerTab.select(url, slug: slug)
            } else {
                next.readerTab.openSelected(url)
            }
        }
        if let parent { parent.addTabbedWindow(window, ordered: .above) }
        if show { present(window) }
        return window
    }
    func closed(_ window: ReaderWindow) {
        windows.removeAll { $0 === window }
        if activeWindow === window { activeWindow = nil }
    }
    func open(_ urls: [URL], in initial: ReaderWindow? = nil) {
        var current = initial ?? self.current
        for url in urls where url.isFileURL {
            let window =
                current.flatMap { $0.readerTab.document == nil && $0.readerTab.tree == nil ? $0 : nil }
                ?? create(after: current)
            window.readerTab.openSelected(url)
            window.updateDocument()
            present(window)
            current = window
        }
    }
    func panel(files: Bool = true, folders: Bool = true) {
        let panel = NSOpenPanel()
        panel.canChooseDirectories = folders
        panel.canChooseFiles = files
        panel.allowsMultipleSelection = true
        panel.allowedContentTypes = (folders ? [.folder] : []) + (files ? WorkspaceTree.extensions.compactMap { UTType(filenameExtension: $0) } : [])
        let parent = current
        panel.begin { result in if result == .OK { self.open(panel.urls, in: parent) } }
    }
    func clipboard() {
        guard let text = NSPasteboard.general.string(forType: .string) else {
            NSSound.beep()
            return
        }
        create(after: current).readerTab.clipboard(text)
    }
    func authorize(for tab: ReaderTab?, folder: URL? = nil) {
        let panel = NSOpenPanel()
        panel.canChooseDirectories = true
        panel.canChooseFiles = false
        panel.directoryURL = folder
        panel.prompt = Preferences.shared.values.localized("Authorize Folder")
        panel.begin { result in
            guard result == .OK, let url = panel.url else { return }
            do {
                if let tab { try tab.authorize(url) } else { try self.vault.add(folder: url) }
                self.permissionsChanged(except: tab)
            } catch { NSApp.presentError(error) }
        }
    }
    func permissionsChanged(except tab: ReaderTab? = nil) {
        for window in windows where window.readerTab !== tab { window.readerTab.permissionsChanged() }
        NotificationCenter.default.post(name: .init("iViewer.permissions"), object: nil)
    }
    static func restoreWindow(
        withIdentifier identifier: NSUserInterfaceItemIdentifier, state: NSCoder,
        completionHandler: @escaping (NSWindow?, Error?) -> Void
    ) {
        guard Preferences.shared.values.restoreWindows else {
            completionHandler(nil, nil)
            return
        }
        let window = shared.create(show: false)
        window.identifier = identifier
        if state.containsValue(forKey: "tab"), let bytes = state.decodeObject(of: NSData.self, forKey: "tab") as Data?,
            let snapshot = try? JSONDecoder().decode(WindowSession.Tab.self, from: bytes)
        {
            snapshot.restore(into: window.readerTab)
        }
        window.updateDocument()
        completionHandler(window, nil)
    }
}
