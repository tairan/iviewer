import Foundation

// Resolve the original path in filesystem order (including symlinks preceding "..").
func existingLocalPath(_ url: URL) -> String? {
    guard url.isFileURL, url.host == nil || url.host == "" || url.host == "localhost",
          !url.path.contains("\0"), let resolved = realpath(url.path, nil) else { return nil }
    defer { free(resolved) }
    return String(cString: resolved)
}

public final class SandboxVault {
    public struct Access {
        fileprivate let folderID: String
        fileprivate let token: UUID
        public let url: URL
    }

    private struct Folder {
        var url: URL
        var tokens: Set<UUID> = []
    }
    private let lock = NSLock()
    private let defaults: UserDefaults
    private let key = "iViewer.folderBookmarks"
    private var folders: [String: Folder] = [:]
    private var bookmarks: [String: Data]

    public init(defaults: UserDefaults = .standard) {
        self.defaults = defaults
        bookmarks = defaults.dictionary(forKey: key) as? [String: Data] ?? [:]
        for (id, data) in bookmarks {
            var stale = false
            guard let url = try? URL(resolvingBookmarkData: data, options: [.withSecurityScope, .withoutUI],
                                     relativeTo: nil, bookmarkDataIsStale: &stale) else { continue }
            folders[id] = Folder(url: url)
            if stale, let renewed = try? makeBookmark(url) { bookmarks[id] = renewed }
        }
        defaults.set(bookmarks, forKey: key)
    }

    private func makeBookmark(_ url: URL) throws -> Data {
        let active = url.startAccessingSecurityScopedResource()
        defer { if active { url.stopAccessingSecurityScopedResource() } }
        return try url.bookmarkData(options: [.withSecurityScope, .securityScopeAllowOnlyReadAccess],
                                    includingResourceValuesForKeys: nil, relativeTo: nil)
    }

    public func add(folder url: URL) throws {
        let active = url.startAccessingSecurityScopedResource()
        defer { if active { url.stopAccessingSecurityScopedResource() } }
        guard let path = existingLocalPath(url), try url.resourceValues(forKeys: [.isDirectoryKey]).isDirectory == true else {
            throw CocoaError(.fileReadInvalidFileName)
        }
        let data = try makeBookmark(url)
        var stale = false
        let scoped = try URL(resolvingBookmarkData: data, options: [.withSecurityScope, .withoutUI], relativeTo: nil, bookmarkDataIsStale: &stale)
        lock.withLock {
            guard !folders.values.contains(where: { existingLocalPath($0.url) == path }) else { return }
            let id = UUID().uuidString
            bookmarks[id] = data
            folders[id] = Folder(url: scoped)
            defaults.set(bookmarks, forKey: key)
        }
    }

    public func list() -> [URL] { lock.withLock { folders.values.map(\.url).sorted { $0.path < $1.path } } }

    public func remove(folder url: URL) {
        lock.withLock {
            let path = existingLocalPath(url)
            guard let (id, folder) = folders.first(where: { entry in
                entry.value.url.path == url.path || (path != nil && existingLocalPath(entry.value.url) == path)
            }) else { return }
            if !folder.tokens.isEmpty { folder.url.stopAccessingSecurityScopedResource() }
            folders.removeValue(forKey: id)
            bookmarks.removeValue(forKey: id)
            defaults.set(bookmarks, forKey: key)
        }
    }

    public func startAccessing(url: URL) -> Access? {
        lock.withLock {
            for (id, folder) in folders {
                let first = folder.tokens.isEmpty
                guard !first || folder.url.startAccessingSecurityScopedResource() else { continue }
                if let root = existingLocalPath(folder.url), let target = existingLocalPath(url),
                   target == root || target.hasPrefix(root == "/" ? "/" : root + "/") {
                    let token = UUID()
                    folders[id]?.tokens.insert(token)
                    return Access(folderID: id, token: token, url: URL(fileURLWithPath: target))
                }
                if first { folder.url.stopAccessingSecurityScopedResource() }
            }
            return nil
        }
    }

    public func stopAccessing(_ access: Access) {
        lock.withLock {
            guard folders[access.folderID]?.tokens.remove(access.token) != nil,
                  let folder = folders[access.folderID], folder.tokens.isEmpty else { return }
            folder.url.stopAccessingSecurityScopedResource()
        }
    }

    public func canAccess(url: URL) -> Bool {
        guard let access = startAccessing(url: url) else { return false }
        stopAccessing(access)
        return true
    }

    public func missingDirectoryFor(assetURL: URL, documentURL: URL) -> URL? {
        guard assetURL.isFileURL, documentURL.isFileURL, assetURL != documentURL else { return nil }
        let folder = documentURL.deletingLastPathComponent()
        guard !canAccess(url: assetURL), !canAccess(url: folder) else { return nil }
        // The hint may be needed before realpath can traverse the parent. The lexical
        // fallback is only for positioning the picker. It never grants access.
        let root = existingLocalPath(folder) ?? folder.standardizedFileURL.path
        let path = existingLocalPath(assetURL) ?? assetURL.standardizedFileURL.path
        return path.hasPrefix(root == "/" ? "/" : root + "/") ? folder : nil
    }

    deinit {
        for folder in folders.values where !folder.tokens.isEmpty { folder.url.stopAccessingSecurityScopedResource() }
    }
}
