import CryptoKit
import XCTest
@testable import iViewerCore

final class AnnotationStoreTests: TestWorkspace {
    func testSymlinkSharesReadingProgressAndAnnotations() throws {
        let source = try file("original.md"), alias = root.appendingPathComponent("alias.md")
        try FileManager.default.createSymbolicLink(at: alias, withDestinationURL: source)
        let store = AnnotationStore(baseDirectory: root), progress = ReadingProgressStore(defaults: defaults)
        let saved = ReadingProgressStore.Progress(anchor: .init(sourceLine: 5, offsetRatio: 0.3), zoom: 1.5)
        try progress.save(saved, for: alias)
        let note = Annotation(quote: .init(exact: "x", prefix: "", suffix: ""), position: .init(start: 0, end: 1), comment: "Keep")
        try store.apply(.init(upserts: [note]), for: source)
        for url in [source, alias] {
            XCTAssertEqual(progress.progress(for: url), saved)
            XCTAssertEqual(try store.load(for: url), [note])
        }
        try store.apply(.init(deleted: [note.id]), for: alias)
        XCTAssertEqual(try store.load(for: source), [])
    }
    func testOpeningLegacySymlinkKeysMigratesBothStores() throws {
        let source = try file("review.md"), alias = root.appendingPathComponent("old-link.md")
        try FileManager.default.createSymbolicLink(at: alias, withDestinationURL: source)
        let path = alias.standardizedFileURL.path
        let progress = ReadingProgressStore(defaults: defaults)
        let old = [["path": path, "progress": ["anchor": ["sourceLine": 8, "offsetRatio": 0.5], "zoom": 1.5]]] as [[String: Any]]
        defaults.set(try JSONSerialization.data(withJSONObject: old), forKey: "iViewer.readingProgress")
        let expected = ReadingProgressStore.Progress(anchor: .init(sourceLine: 8, offsetRatio: 0.5), zoom: 1.5)
        let note = Annotation(quote: .init(exact: "x", prefix: "", suffix: ""), position: .init(start: 0, end: 1), comment: "Old")
        let folder = root.appendingPathComponent("iViewer/annotations")
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let hash = SHA256.hash(data: Data(path.utf8)).map { String(format: "%02x", $0) }.joined()
        try JSONEncoder().encode([note]).write(to: folder.appendingPathComponent(hash + ".json"))
        let notes = AnnotationStore(baseDirectory: root)
        for url in [alias, source] {
            XCTAssertEqual(progress.progress(for: url), expected)
            XCTAssertEqual(try notes.load(for: url), [note])
        }
    }
    func testRoundTripAndOrderedReviewLeaveDocumentIntact() throws {
        let doc = try file("source/report.md", "Once\nupon a time"), other = try file("other/report.md")
        let original = try Data(contentsOf: doc)
        let store = AnnotationStore(baseDirectory: root)
        let first = Annotation(quote: .init(exact: "Once\nupon", prefix: "", suffix: " a"), position: .init(start: 0, end: 9), comment: "Check the opening")
        let second = Annotation(quote: .init(exact: "time", prefix: " a ", suffix: ""), position: .init(start: 12, end: 16), comment: "Add a date")
        try store.apply(.init(upserts: [second, first]), for: doc)
        XCTAssertEqual(try AnnotationStore(baseDirectory: root).load(for: doc), [second, first])
        XCTAssertEqual(try store.load(for: other), [])
        XCTAssertEqual(try Data(contentsOf: doc), original)
        XCTAssertEqual(try FileManager.default.contentsOfDirectory(atPath: doc.deletingLastPathComponent().path), ["report.md"])
        let files = try FileManager.default.contentsOfDirectory(atPath: root.appendingPathComponent("iViewer/annotations").path)
        XCTAssertNotNil(try XCTUnwrap(files.first).range(of: "^[0-9a-f]{64}\\.json$", options: .regularExpression))
        let review = AnnotationStore.reviewMarkdown([second, first], document: doc)
        XCTAssertTrue(review.contains("## 1. Text 0–9\n\n> Once\n> upon\n\nCheck the opening"))
        XCTAssertTrue(review.hasSuffix("Add a date\n"))
        let chinese = AnnotationStore.reviewMarkdown([first], document: doc, locale: "zh-Hans")
        XCTAssertTrue(chinese.contains("# 审阅批注 — report.md"))
        XCTAssertTrue(chinese.contains("## 1. 正文 0–9"))
        try store.apply(.init(deleted: [first.id, second.id]), for: doc)
        XCTAssertEqual(try store.load(for: doc), [])
    }
}
