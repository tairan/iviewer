import AppKit

// AppKit restores tab groups and frames from its state archive. Retain a session
// for launches where the system-wide “Close windows when quitting” setting wins.
struct WindowSession: Codable {
    struct Tab: Codable {
        let folderPath: String?
        let fileBookmark: Data?
        let clipboard: String?
        @MainActor init(_ window: ReaderWindow) {
            let tab = window.readerTab
            folderPath = tab.tree?.url.path
            fileBookmark = try? tab.file?.bookmarkData(
                options: [.withSecurityScope, .securityScopeAllowOnlyReadAccess], includingResourceValuesForKeys: nil,
                relativeTo: nil)
            clipboard = tab.file == nil ? tab.document?.markdown : nil
        }
        @MainActor func restore(into tab: ReaderTab) {
            if let folderPath { try? tab.showFolder(URL(fileURLWithPath: folderPath)) }
            if let fileBookmark {
                var stale = false
                if let url = try? URL(
                    resolvingBookmarkData: fileBookmark, options: [.withSecurityScope, .withoutUI], relativeTo: nil,
                    bookmarkDataIsStale: &stale)
                {
                    tab.openSelected(url)
                }
            } else if let clipboard {
                tab.clipboard(clipboard)
            }
        }
    }
    struct Group: Codable {
        let tabs: [Tab]
        let active: Int
        let frame: String
    }
    let groups: [Group]
    private static let key = "iViewer.windowSession"

    @MainActor static func save(_ manager: WindowManager) {
        guard Preferences.shared.values.restoreWindows else {
            clear()
            return
        }
        var seen = Set<ObjectIdentifier>()
        var groups: [Group] = []
        for window in NSApp.orderedWindows.compactMap({ $0 as? ReaderWindow }) + manager.windows
        where !seen.contains(ObjectIdentifier(window)) {
            let tabs = window.tabbedWindows?.compactMap { $0 as? ReaderWindow } ?? [window]
            for tab in tabs { seen.insert(ObjectIdentifier(tab)) }
            let active = tabs.firstIndex { $0 === window.tabGroup?.selectedWindow } ?? 0
            groups.append(Group(tabs: tabs.map(Tab.init), active: active, frame: NSStringFromRect(window.frame)))
        }
        if let data = try? JSONEncoder().encode(Self(groups: groups)) { Preferences.shared.defaults.set(data, forKey: key) }
    }
    @MainActor static func restore(_ manager: WindowManager) {
        guard manager.windows.isEmpty, Preferences.shared.values.restoreWindows,
            let data = Preferences.shared.defaults.data(forKey: key),
            let session = try? JSONDecoder().decode(Self.self, from: data)
        else { return }
        for group in session.groups.reversed() {
            var windows: [ReaderWindow] = []
            for snapshot in group.tabs {
                let window = manager.create(after: windows.last, show: false)
                snapshot.restore(into: window.readerTab)
                window.updateDocument()
                windows.append(window)
            }
            guard windows.indices.contains(group.active) else { continue }
            let selected = windows[group.active]
            selected.setFrame(NSRectFromString(group.frame), display: false)
            selected.makeKeyAndOrderFront(nil)
        }
    }
    static func clear() { Preferences.shared.defaults.removeObject(forKey: key) }
}
