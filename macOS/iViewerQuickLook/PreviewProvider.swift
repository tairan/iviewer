import QuickLookUI
import UniformTypeIdentifiers

final class PreviewProvider: QLPreviewProvider, QLPreviewingController {
    func providePreview(for request: QLFilePreviewRequest) async throws -> QLPreviewReply {
        let renderer = QuickLookRenderer(bundle: Bundle(for: Self.self))
        return QLPreviewReply(dataOfContentType: .html, contentSize: CGSize(width: 860, height: 1000)) { reply in
            reply.stringEncoding = .utf8
            return try renderer.render(file: request.fileURL)
        }
    }
}
