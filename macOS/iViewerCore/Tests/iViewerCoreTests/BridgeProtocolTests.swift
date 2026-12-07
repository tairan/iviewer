import XCTest
@testable import iViewerCore

final class BridgeProtocolTests: XCTestCase {
    func roundTrip<T: Codable & Equatable>(_ message: T) throws {
        let data = try JSONEncoder().encode(message)
        let json = try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? [String: Any])
        XCTAssertNotNil(json["type"] as? String)
        XCTAssertEqual(try JSONDecoder().decode(T.self, from: data), message)
    }
    func testBothWireDirections() throws {
        let options = ExportOptions()
        let anchor = ScrollAnchor(sourceLine: 4, offsetRatio: 0.25)
        let outgoing: [NativeToWebMessage] = [.renderDocument(.init(docId: "d", path: "p", baseDir: "b", markdown: "# A", scrollState: anchor)), .updateDocument(.init(docId: "d", markdown: "new")), .setPreferences(.init()), .setViewMode(.init(mode: .raw)), .setRemarkMode(.init(enabled: true)), .search(.init(query: "A", caseSensitive: false, action: .next)), .scrollToHeading(.init(slug: "a")), .reloadLocalAssets, .annotationsDidChange(.init(docId: "d", annotations: [])), .annotationAction(.init(id: "note", remove: true)), .prepareToPrint, .exportRequest(requestId: "42", .init(format: .docx, options: options))]
        try outgoing.forEach(roundTrip)
        let incoming: [WebToNativeMessage] = [.ready, .viewModeChanged(.init(mode: .rendered)), .tocUpdated(.init(items: [.init(slug: "a", title: "A", level: 1)], hasSlidev: true)), .activeHeadingChanged(.init(slug: "a")), .scrollAnchorChanged(anchor), .searchResult(.init(current: 1, total: 2)), .openLink(.init(href: "doc.md", isExternal: false, openInNewTab: true)), .annotationMutated(.init(deleted: ["note"])), .copyText(.init(text: "copy")), .saveImage(.init(filename: "image", mimeType: .png, base64: "AA==")), .exportResponse(requestId: "42", .init(ok: true)), .exportChunk(requestId: "42", .init(index: 0, base64: "AA==")), .exportComplete(requestId: "42", .init(chunkCount: 1, mimeType: "text/html"))]
        try incoming.forEach(roundTrip)
        let wire = Data(#"{"type":"exportRequest","requestId":"42","payload":{"format":"docx","options":{"imageScale":2,"paperSize":"A4","printBackground":true}}}"#.utf8)
        XCTAssertEqual(try JSONDecoder().decode(NativeToWebMessage.self, from: wire), outgoing.last)
    }
    func testRejectsUnknownTypeMissingRequestIDAndInvalidMode() {
        for json in [#"{"type":"unknown"}"#, #"{"type":"exportResponse","payload":{"ok":true}}"#] {
            XCTAssertThrowsError(try JSONDecoder().decode(WebToNativeMessage.self, from: Data(json.utf8)))
        }
        XCTAssertThrowsError(try JSONDecoder().decode(NativeToWebMessage.self, from: Data(#"{"type":"setViewMode","payload":{"mode":"edit"}}"#.utf8)))
    }
}
