import XCTest
@testable import iViewerCore

final class SandboxVaultTests: TestWorkspace {
    func testRestorationBalancedLeasesAndRevocation() throws {
        let asset = try file("docs/images/a.png"), doc = try file("docs/readme.md")
        let folder = doc.deletingLastPathComponent()
        let vault = SandboxVault(defaults: defaults)
        XCTAssertEqual(vault.missingDirectoryFor(assetURL: asset, documentURL: doc), folder)
        try vault.add(folder: folder)
        try vault.add(folder: folder)
        let restored = SandboxVault(defaults: defaults)
        XCTAssertEqual(restored.list().count, 1)
        let first = try XCTUnwrap(restored.startAccessing(url: asset))
        let second = try XCTUnwrap(restored.startAccessing(url: doc))
        restored.stopAccessing(first)
        restored.stopAccessing(first)
        XCTAssertNil(restored.missingDirectoryFor(assetURL: asset, documentURL: doc))
        restored.remove(folder: folder)
        XCTAssertFalse(restored.canAccess(url: asset))
        restored.stopAccessing(second)
        XCTAssertTrue(SandboxVault(defaults: defaults).list().isEmpty)
    }
    func testPathComponentsSymlinksAndNonFileURLs() throws {
        let inside = try file("docs/a.md"), outside = try file("docs-other/private.md")
        let folder = inside.deletingLastPathComponent()
        let vault = SandboxVault(defaults: defaults)
        XCTAssertNil(vault.missingDirectoryFor(assetURL: outside, documentURL: inside))
        XCTAssertNil(vault.missingDirectoryFor(assetURL: inside, documentURL: inside))
        XCTAssertThrowsError(try vault.add(folder: inside))
        try vault.add(folder: folder)
        XCTAssertTrue(vault.canAccess(url: inside))
        XCTAssertNil(vault.missingDirectoryFor(assetURL: folder.appendingPathComponent("absent.png"), documentURL: inside))
        XCTAssertFalse(vault.canAccess(url: outside))
        XCTAssertFalse(vault.canAccess(url: folder.appendingPathComponent("../docs-other/private.md")))
        let link = folder.appendingPathComponent("other")
        try FileManager.default.createSymbolicLink(at: link, withDestinationURL: outside.deletingLastPathComponent())
        XCTAssertFalse(vault.canAccess(url: link.appendingPathComponent("private.md")))
        XCTAssertFalse(vault.canAccess(url: URL(string: "https://example.com/a.md")!))
    }
}
