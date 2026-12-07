import XCTest
import iViewerCore

final class QuickLookTests: XCTestCase {
    func testBundledRenderer() throws {
        let plugins = try XCTUnwrap(Bundle.main.builtInPlugInsURL)
        let bundle = try XCTUnwrap(Bundle(url: plugins.appendingPathComponent("iViewerQuickLook.appex")))
        let registration = try XCTUnwrap(bundle.infoDictionary?["NSExtension"] as? [String: Any])
        let attributes = try XCTUnwrap(registration["NSExtensionAttributes"] as? [String: Any])
        XCTAssertEqual(attributes["QLIsDataBasedPreview"] as? Bool, true)
        let renderer = QuickLookRenderer(bundle: bundle)
        for name in ["01-gfm-basics", "03-math-latex", "06-xss-security", "07-large-5mb"] {
            let file = try XCTUnwrap(Bundle(for: Self.self).url(forResource: name, withExtension: "md"))
            let start = ProcessInfo.processInfo.systemUptime
            let bytes = try renderer.render(file: file, locale: "en")
            let milliseconds = (ProcessInfo.processInfo.systemUptime - start) * 1000
            print(String(format: "Quick Look %@ %.2f ms, %d HTML bytes", name, milliseconds, bytes.count))
            XCTAssertLessThan(milliseconds, 300)
            let html = try XCTUnwrap(String(data: bytes, encoding: .utf8))
            XCTAssertTrue(html.hasPrefix("<!doctype html>"))
            XCTAssertTrue(html.contains("prefers-color-scheme:dark"))
            XCTAssertNil(html.range(of: #"<script\b|<[a-z][^<>]*\son[a-z]+=|(?:href|src)=["']javascript:"#, options: [.regularExpression, .caseInsensitive]))
            XCTAssertEqual(html.contains("Document truncated for Quick Look"), name.hasPrefix("07"))
            switch name.prefix(2) {
            case "01": XCTAssertTrue(html.contains("<table>")); XCTAssertTrue(html.contains("Editorial handbook"))
            case "03": XCTAssertTrue(html.contains("class=\"katex\"")); XCTAssertTrue(html.contains("math-error"))
            case "06": XCTAssertTrue(html.contains("The paragraph after the rejected content"))
            default:
                XCTAssertGreaterThan(try file.resourceValues(forKeys: [.fileSizeKey]).fileSize ?? 0, 5_000_000)
                XCTAssertFalse(html.contains("Review 672"))
            }
        }
    }
    func testChineseQuickLookMetadataDiagramAndTruncation() throws {
        let bundle = try XCTUnwrap(Bundle(url: XCTUnwrap(Bundle.main.builtInPlugInsURL).appendingPathComponent("iViewerQuickLook.appex")))
        let file = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + ".md")
        defer { try? FileManager.default.removeItem(at: file) }
        try ("---\ntitle: 示例\n---\n```dot\ngraph {a}\n```\n" + String(repeating: "x", count: QuickLookRenderer.byteLimit)).write(to: file, atomically: true, encoding: .utf8)
        let html = String(decoding: try QuickLookRenderer(bundle: bundle).render(file: file, locale: "zh-Hans"), as: UTF8.self)
        for label in ["文档元数据", "在 iViewer 中打开以查看图表", "快速查看已截断文档"] { XCTAssertTrue(html.contains(label)) }
    }
    func testPreviewBoundaryDecoding() throws {
        let text = "文档末尾"
        for trim in 1...2 {
            XCTAssertEqual(try DocumentModel.decode(Data(text.utf8.dropLast(trim)), truncated: true), "文档末")
        }
        XCTAssertEqual(try DocumentModel.decode(Data([0xd6, 0xd0, 0xce]), truncated: true), "中")
    }
}
