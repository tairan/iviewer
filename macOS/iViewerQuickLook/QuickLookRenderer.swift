import Foundation
import JavaScriptCore
import iViewerCore

struct QuickLookRenderer {
    static let byteLimit = 200 * 1024
    let bundle: Bundle

    func render(file: URL, locale: String = ReaderLanguage.resolve()) throws -> Data {
        let handle = try FileHandle(forReadingFrom: file)
        defer { try? handle.close() }
        let length = try handle.seekToEnd()
        try handle.seek(toOffset: 0)
        let bytes = try handle.read(upToCount: Self.byteLimit) ?? Data()
        let truncated = length > bytes.count
        let markdown = try DocumentModel.decode(bytes, truncated: truncated)
        guard let script = bundle.url(forResource: "quicklook-ssr", withExtension: "js", subdirectory: "QuickLook"),
              let context = JSContext() else { throw CocoaError(.fileReadNoSuchFile) }
        context.evaluateScript(try String(contentsOf: script, encoding: .utf8), withSourceURL: script)
        let options: [String: Any] = ["truncated": truncated, "filename": file.lastPathComponent, "locale": locale]
        guard context.exception == nil,
              let result = context.objectForKeyedSubscript("renderQuickLookHTML")?.call(withArguments: [markdown, options]),
              context.exception == nil, result.isString, let html = result.toString() else {
            throw NSError(domain: "iViewer.QuickLook", code: 1, userInfo: [NSLocalizedDescriptionKey: context.exception?.toString() ?? "Preview rendering failed"])
        }
        return Data(html.utf8)
    }
}
