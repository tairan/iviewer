import XCTest
@testable import iViewerCore

final class DocumentModelTests: TestWorkspace {
    func testHistoryAnchorBranchesAndFailedNavigation() throws {
        let a = try file("a.md", "A"), b = try file("b.md", "B")
        var model = DocumentModel()
        XCTAssertThrowsError(try model.navigate(to: .init(url: URL(string: "https://example.com")!)))
        try model.navigate(to: .init(url: a))
        try model.navigate(to: .init(url: a, anchor: "chapter"))
        try model.navigate(to: .init(url: b))
        try model.goBack()
        XCTAssertEqual(model.location, .init(url: a, anchor: "chapter"))
        XCTAssertEqual(model.markdown, "A")
        try model.goForward()
        XCTAssertEqual(model.markdown, "B")
        try model.goBack()
        XCTAssertThrowsError(try model.navigate(to: .init(url: root.appendingPathComponent("absent"))))
        XCTAssertTrue(model.canGoForward)
        try model.navigate(to: .init(url: a, anchor: "new"))
        XCTAssertFalse(model.canGoForward)
        try Data("Edited".utf8).write(to: a, options: .atomic)
        try model.reload()
        try FileManager.default.removeItem(at: a)
        XCTAssertThrowsError(try model.reload())
        XCTAssertEqual(model.markdown, "Edited")
    }
    func testDecoding() throws {
        let text = "# 中文"
        XCTAssertEqual(try DocumentModel.decode(Data()), "")
        for (bom, encoding): ([UInt8], String.Encoding) in [([], .utf8), ([0xef, 0xbb, 0xbf], .utf8), ([], .utf16LittleEndian), ([0xff, 0xfe], .utf16LittleEndian), ([0xfe, 0xff], .utf16BigEndian)] {
            XCTAssertEqual(try DocumentModel.decode(Data(bom) + text.data(using: encoding)!), text)
        }
        XCTAssertEqual(try DocumentModel.decode(Data([35, 32, 0xd6, 0xd0, 0xce, 0xc4])), text)
        XCTAssertThrowsError(try DocumentModel.decode(Data([0xff, 0xfe, 0x01])))
    }
    func testReadingProgressEvictionAndRefresh() throws {
        let store = ReadingProgressStore(defaults: defaults)
        let progress = ReadingProgressStore.Progress(anchor: .init(sourceLine: 42, offsetRatio: 0.5), zoom: 1.2)
        func url(_ i: Int) -> URL { root.appendingPathComponent("\(i).md") }
        for i in 0..<200 { try store.save(progress, for: url(i)) }
        try store.save(progress, for: url(0))
        try store.save(progress, for: url(200))
        let restored = ReadingProgressStore(defaults: defaults)
        XCTAssertEqual(restored.progress(for: url(0)), progress)
        XCTAssertNil(restored.progress(for: url(1)))
        XCTAssertEqual(restored.progress(for: url(200)), progress)
    }
}
