import XCTest
@testable import iViewerCore

final class WorkspaceTreeTests: TestWorkspace {
    func testFilteredRecursiveTree() throws {
        for path in [".git/config", ".hidden.md", "node_modules/p.md", "a.txt", "docs/intro.MDX", "docs/figure.png", "draft.md", "a.mdown", "b.markdown", "c.mkd", "d.mdwn"] { _ = try file(path) }
        try FileManager.default.createSymbolicLink(at: root.appendingPathComponent("loop"), withDestinationURL: root)
        let nodes = try XCTUnwrap(WorkspaceTree.load(directory: root).children)
        XCTAssertEqual(nodes.map(\.url.lastPathComponent), ["docs", "a.mdown", "b.markdown", "c.mkd", "d.mdwn", "draft.md"])
        XCTAssertEqual(nodes[0].children?.map(\.url.lastPathComponent), ["intro.MDX"])
        XCTAssertEqual(nodes, try WorkspaceTree.load(directory: root, includeNonMarkdown: false).children)
        let all = try XCTUnwrap(WorkspaceTree.load(directory: root, includeNonMarkdown: true).children)
        XCTAssertEqual(all.map(\.url.lastPathComponent), ["docs", "a.mdown", "a.txt", "b.markdown", "c.mkd", "d.mdwn", "draft.md"])
        XCTAssertEqual(all[0].children?.map(\.url.lastPathComponent), ["figure.png", "intro.MDX"])
    }
}
