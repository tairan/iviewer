import CoreFoundation
import Foundation

public func canonicalDocumentURL(_ url: URL) -> URL {
    url.resolvingSymlinksInPath().standardizedFileURL
}

public struct DocumentModel {
    public struct Location: Equatable {
        public var url: URL
        public var anchor: String?
        public init(url: URL, anchor: String? = nil) { self.url = url; self.anchor = anchor }
    }
    public private(set) var location: Location?
    public private(set) var markdown = ""
    private var back: [Location] = []
    private var forward: [Location] = []
    public var canGoBack: Bool { !back.isEmpty }
    public var canGoForward: Bool { !forward.isEmpty }
    public var backDestination: Location? { back.last }
    public var forwardDestination: Location? { forward.last }
    public init() {}

    public static func decode(_ data: Data, truncated: Bool = false) throws -> String {
        if truncated && !data.isEmpty {
            // Prefer a valid UTF-8 prefix before allowing a GBK decoder to reinterpret it.
            var lead = data.count - 1
            while lead > 0, data[lead] & 0xc0 == 0x80, data.count - lead < 4 { lead -= 1 }
            let byte = data[lead]
            let expected = (0xc2...0xdf).contains(byte) ? 2 : (0xe0...0xef).contains(byte) ? 3 : (0xf0...0xf4).contains(byte) ? 4 : 0
            if data.count - lead < expected, let prefix = String(data: data.prefix(lead), encoding: .utf8) {
                return prefix.hasPrefix("\u{feff}") ? String(prefix.dropFirst()) : prefix
            }
            for trim in 0...min(3, data.count) {
                if let text = try? decode(data.dropLast(trim)) { return text }
            }
            throw CocoaError(.fileReadInapplicableStringEncoding)
        }
        if data.starts(with: [0xff, 0xfe]) || data.starts(with: [0xfe, 0xff]) {
            guard data.count.isMultiple(of: 2), let text = String(data: data.dropFirst(2), encoding: data.first == 0xff ? .utf16LittleEndian : .utf16BigEndian) else { throw CocoaError(.fileReadInapplicableStringEncoding) }
            return text
        }
        if data.starts(with: [0xef, 0xbb, 0xbf]), let text = String(data: data.dropFirst(3), encoding: .utf8) { return text }
        // BOM-less UTF-16 Markdown usually begins with ASCII markup and interleaved NULs.
        if data.count >= 2, data.count.isMultiple(of: 2), data[0] == 0 || data[1] == 0,
           let text = String(data: data, encoding: data[0] == 0 ? .utf16BigEndian : .utf16LittleEndian) { return text }
        if let text = String(data: data, encoding: .utf8) { return text }
        let gbk = CFStringConvertEncodingToNSStringEncoding(CFStringEncoding(CFStringEncodings.GBK_95.rawValue))
        guard let text = String(data: data, encoding: .init(rawValue: gbk)) else { throw CocoaError(.fileReadInapplicableStringEncoding) }
        return text
    }

    private mutating func load(_ destination: Location) throws {
        guard destination.url.isFileURL, [nil, "", "localhost"].contains(destination.url.host) else { throw URLError(.unsupportedURL) }
        if location?.url != destination.url { markdown = try Self.decode(Data(contentsOf: destination.url)) }
        location = destination
    }
    public mutating func navigate(to destination: Location) throws {
        guard destination != location else { return }
        let previous = location
        try load(destination)
        if let previous { back.append(previous) }
        forward.removeAll()
    }
    public mutating func goBack() throws {
        guard let previous = back.last, let current = location else { return }
        try load(previous)
        back.removeLast()
        forward.append(current)
    }
    public mutating func goForward() throws {
        guard let next = forward.last, let current = location else { return }
        try load(next)
        forward.removeLast()
        back.append(current)
    }
    public mutating func reload() throws {
        if let location { markdown = try Self.decode(Data(contentsOf: location.url)) }
    }
}

public final class ReadingProgressStore {
    public struct Progress: Codable, Equatable {
        public let anchor: ScrollAnchor
        public let zoom: Double
        public init(anchor: ScrollAnchor, zoom: Double) { self.anchor = anchor; self.zoom = zoom }
    }
    private struct Entry: Codable { let path: String; let progress: Progress }
    private let key = "iViewer.readingProgress"
    private let defaults: UserDefaults
    private static let lock = NSLock()
    public init(defaults: UserDefaults = .standard) { self.defaults = defaults }
    private func entries() -> [Entry] {
        defaults.data(forKey: key).flatMap { try? JSONDecoder().decode([Entry].self, from: $0) } ?? []
    }
    public func save(_ progress: Progress, for url: URL) throws {
        try Self.lock.withLock {
            let path = canonicalDocumentURL(url).path
            var recent = Array(entries().filter { $0.path != path && $0.path != url.standardizedFileURL.path }.suffix(199))
            recent.append(Entry(path: path, progress: progress))
            defaults.set(try JSONEncoder().encode(recent), forKey: key)
        }
    }
    public func progress(for url: URL) -> Progress? {
        Self.lock.withLock {
            var recent = entries()
            let path = canonicalDocumentURL(url).path
            if let entry = recent.last(where: { $0.path == path }) { return entry.progress }
            guard let i = recent.lastIndex(where: { $0.path == url.standardizedFileURL.path }) else { return nil }
            let progress = recent[i].progress
            recent[i] = Entry(path: path, progress: progress)
            if let data = try? JSONEncoder().encode(recent) { defaults.set(data, forKey: key) }
            return progress
        }
    }
}
