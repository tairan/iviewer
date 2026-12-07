import XCTest
@testable import iViewerCore

final class FileWatcherTests: TestWorkspace {
    func testAtomicReplacementInPlaceEditRenameAndRecreation() throws {
        let url = try file("doc.md")
        let modified = expectation(description: "atomic replacement")
        let inplace = expectation(description: "in-place update")
        let removed = expectation(description: "rename")
        let recreated = expectation(description: "recreation")
        let expected: [(FileWatcher.Change, XCTestExpectation)] = [(.modified, modified), (.modified, inplace), (.deletedOrRenamed, removed), (.modified, recreated)]
        var index = 0
        let watcher = try FileWatcher(url: url) { event in
            guard index < expected.count else { return XCTFail("Unexpected change") }
            let (kind, signal) = expected[index]
            index += 1
            XCTAssertEqual(event, kind)
            signal.fulfill()
        }
        defer { watcher.stop() }
        try Data("First".utf8).write(to: url, options: .atomic)
        try Data("Second".utf8).write(to: url, options: .atomic)
        wait(for: [modified], timeout: 3)
        let handle = try FileHandle(forWritingTo: url)
        try handle.write(contentsOf: Data("Edited".utf8))
        try handle.close()
        wait(for: [inplace], timeout: 3)
        try FileManager.default.moveItem(at: url, to: root.appendingPathComponent("renamed.md"))
        wait(for: [removed], timeout: 3)
        try Data("Edited".utf8).write(to: url, options: .atomic)
        wait(for: [recreated], timeout: 3)
    }
    func testIdenticalContentAndSiblingChangesAreIgnored() throws {
        let url = try file("doc.md", "Same")
        let event = expectation(description: "duplicate callback")
        event.isInverted = true
        let watcher = try FileWatcher(url: url) { _ in event.fulfill() }
        defer { watcher.stop() }
        try Data("Same".utf8).write(to: url, options: .atomic)
        _ = try file("sibling.md")
        wait(for: [event], timeout: 0.7)
    }
}
