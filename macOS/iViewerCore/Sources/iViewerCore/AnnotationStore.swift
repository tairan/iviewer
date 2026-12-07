import CryptoKit
import Foundation

public struct AnnotationStore {
    private static let lock = NSLock()
    public static let didChange = Notification.Name("iViewer.annotationsDidChange")
    public struct Change {
        fileprivate let directory: URL
        fileprivate let document: URL?
    }
    private let directory: URL
    public init(baseDirectory: URL? = nil) {
        let support = baseDirectory ?? FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        directory = canonicalDocumentURL(support).appendingPathComponent("iViewer/annotations", isDirectory: true)
    }
    public func includes(_ change: Change, document: URL) -> Bool {
        change.directory == directory && (change.document == nil || change.document == canonicalDocumentURL(document))
    }
    private func file(for document: URL) -> URL {
        let hash = SHA256.hash(data: Data(document.path.utf8)).map { String(format: "%02x", $0) }.joined()
        return directory.appendingPathComponent(hash + ".json")
    }
    private func read(_ url: URL) throws -> [Annotation]? {
        do { return try JSONDecoder().decode([Annotation].self, from: Data(contentsOf: url)) }
        catch let error as CocoaError where error.code == .fileReadNoSuchFile { return nil }
    }
    private func write(_ notes: [Annotation], to url: URL) throws {
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        try JSONEncoder().encode(notes).write(to: url, options: .atomic)
    }
    private func latest(for document: URL) throws -> [Annotation] {
        let target = file(for: canonicalDocumentURL(document)), legacy = file(for: document.standardizedFileURL)
        let current = try read(target) ?? []
        guard legacy != target, let old = try read(legacy) else { return current }
        let ids = Set(current.map(\.id))
        let merged = current + old.filter { !ids.contains($0.id) }
        try write(merged, to: target)
        try FileManager.default.removeItem(at: legacy)
        return merged
    }
    public func load(for document: URL) throws -> [Annotation] {
        try Self.lock.withLock { try latest(for: document) }
    }
    public func apply(_ mutation: AnnotationUpdate, for document: URL) throws {
        let key = canonicalDocumentURL(document)
        try Self.lock.withLock {
            let latest = try latest(for: document)
            try write(mutation.applying(to: latest), to: file(for: key))
        }
        NotificationCenter.default.post(name: Self.didChange, object: Change(directory: directory, document: key))
    }
    public func removeAll() throws {
        try Self.lock.withLock {
            if FileManager.default.fileExists(atPath: directory.path) { try FileManager.default.removeItem(at: directory) }
        }
        NotificationCenter.default.post(name: Self.didChange, object: Change(directory: directory, document: nil))
    }
    public static func reviewMarkdown(_ annotations: [Annotation], document: URL, locale: String = "en") -> String {
        let notes = annotations.sorted { ($0.position.start, $0.id) < ($1.position.start, $1.id) }
        let chinese = locale == "zh-Hans"
        var blocks = ["# \(chinese ? "审阅批注" : "Review") — \(document.lastPathComponent)"]
        for (i, note) in notes.enumerated() {
            let quote = note.quote.exact.components(separatedBy: .newlines).map { "> " + $0 }.joined(separator: "\n")
            blocks.append("## \(i + 1). \(chinese ? "正文" : "Text") \(note.position.start)–\(note.position.end)\n\n\(quote)\n\n\(note.comment)")
        }
        return blocks.joined(separator: "\n\n") + "\n"
    }
}
