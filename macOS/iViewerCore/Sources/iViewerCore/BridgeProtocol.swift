import Foundation

public enum ViewMode: String, Codable {
    case rendered
    case raw
    case slidev
}

public enum SearchAction: String, Codable {
    case find
    case next
    case prev
    case clear
}

public enum ExportFormat: String, Codable {
    case docx
    case html
    case richText
}

public enum ImageMimeType: String, Codable {
    case png = "image/png"
    case svg = "image/svg+xml"
}

public struct ScrollAnchor: Codable, Equatable {
    public var sourceLine: Int
    public var offsetRatio: Double

    public init(
        sourceLine: Int,
        offsetRatio: Double
    ) {
        self.sourceLine = sourceLine
        self.offsetRatio = offsetRatio
    }
}

public struct TocItem: Codable, Equatable {
    public var slug: String
    public var title: String
    public var level: Int
    public var children: [TocItem]

    public init(
        slug: String,
        title: String,
        level: Int,
        children: [TocItem] = []
    ) {
        self.slug = slug
        self.title = title
        self.level = level
        self.children = children
    }
}

public struct TextQuoteSelector: Codable, Equatable {
    public var exact: String
    public var prefix: String
    public var suffix: String

    public init(
        exact: String,
        prefix: String,
        suffix: String
    ) {
        self.exact = exact
        self.prefix = prefix
        self.suffix = suffix
    }
}

public struct TextPositionSelector: Codable, Equatable {
    public var start: Int
    public var end: Int

    public init(
        start: Int,
        end: Int
    ) {
        self.start = start
        self.end = end
    }
}

public struct Annotation: Codable, Equatable {
    public var id: String
    public var quote: TextQuoteSelector
    public var position: TextPositionSelector
    public var comment: String
    public var createdAt: String

    public init(
        id: String = UUID().uuidString,
        quote: TextQuoteSelector,
        position: TextPositionSelector,
        comment: String,
        createdAt: String = Date().ISO8601Format()
    ) {
        self.id = id
        self.quote = quote
        self.position = position
        self.comment = comment
        self.createdAt = createdAt
    }
}

public struct RenderPreferences: Codable, Equatable {
    public var theme: String
    public var zoom: Double
    public var contentWidth: Int?
    public var bodyFont: String
    public var chineseFont: String
    public var codeFont: String
    public var lineNumbers: Bool
    public var wrapCode: Bool
    public var showFrontmatter: Bool
    public var disabledDiagrams: [String]
    public var largeDocumentKB: Int?
    public var language: String?
    // Optional in persisted settings from earlier versions. Always set on the wire.
    public var printBackground: Bool? = true

    public init(
        theme: String = "system",
        zoom: Double = 1,
        contentWidth: Int? = 820,
        bodyFont: String = "system-ui",
        chineseFont: String = "PingFang SC",
        codeFont: String = "monospace",
        lineNumbers: Bool = false,
        wrapCode: Bool = false,
        showFrontmatter: Bool = true,
        disabledDiagrams: [String] = []
    ) {
        self.theme = theme
        self.zoom = zoom
        self.contentWidth = contentWidth
        self.bodyFont = bodyFont
        self.chineseFont = chineseFont
        self.codeFont = codeFont
        self.lineNumbers = lineNumbers
        self.wrapCode = wrapCode
        self.showFrontmatter = showFrontmatter
        self.disabledDiagrams = disabledDiagrams
    }
}

public struct ExportOptions: Codable, Equatable {
    public var imageScale: Int
    public var paperSize: String
    public var printBackground: Bool

    public init(
        imageScale: Int = 2,
        paperSize: String = "A4",
        printBackground: Bool = true
    ) {
        self.imageScale = imageScale
        self.paperSize = paperSize
        self.printBackground = printBackground
    }
}

public struct RenderDocument: Codable, Equatable {
    public var docId: String
    public var path: String
    public var baseDir: String
    public var markdown: String
    public var scrollState: ScrollAnchor?
    public var annotations: [Annotation]

    public init(
        docId: String,
        path: String,
        baseDir: String,
        markdown: String,
        scrollState: ScrollAnchor? = nil,
        annotations: [Annotation] = []
    ) {
        self.docId = docId
        self.path = path
        self.baseDir = baseDir
        self.markdown = markdown
        self.scrollState = scrollState
        self.annotations = annotations
    }
}

public struct UpdateDocument: Codable, Equatable {
    public var docId: String
    public var markdown: String

    public init(
        docId: String,
        markdown: String
    ) {
        self.docId = docId
        self.markdown = markdown
    }
}

public struct SetViewMode: Codable, Equatable {
    public var mode: ViewMode

    public init(
        mode: ViewMode
    ) {
        self.mode = mode
    }
}

public struct SetRemarkMode: Codable, Equatable {
    public var enabled: Bool

    public init(
        enabled: Bool
    ) {
        self.enabled = enabled
    }
}

public struct Search: Codable, Equatable {
    public var query: String
    public var caseSensitive: Bool
    public var action: SearchAction

    public init(
        query: String,
        caseSensitive: Bool,
        action: SearchAction
    ) {
        self.query = query
        self.caseSensitive = caseSensitive
        self.action = action
    }
}

public struct Heading: Codable, Equatable {
    public var slug: String

    public init(
        slug: String
    ) {
        self.slug = slug
    }
}

public struct ExportRequest: Codable, Equatable {
    public var format: ExportFormat
    public var options: ExportOptions

    public init(
        format: ExportFormat,
        options: ExportOptions
    ) {
        self.format = format
        self.options = options
    }
}

public struct TocUpdate: Codable, Equatable {
    public var items: [TocItem]
    public var hasSlidev: Bool

    public init(
        items: [TocItem],
        hasSlidev: Bool
    ) {
        self.items = items
        self.hasSlidev = hasSlidev
    }
}

public struct SearchResult: Codable, Equatable {
    public var current: Int
    public var total: Int

    public init(
        current: Int,
        total: Int
    ) {
        self.current = current
        self.total = total
    }
}

public struct OpenLink: Codable, Equatable {
    public var href: String
    public var isExternal: Bool
    public var openInNewTab: Bool

    public init(
        href: String,
        isExternal: Bool,
        openInNewTab: Bool
    ) {
        self.href = href
        self.isExternal = isExternal
        self.openInNewTab = openInNewTab
    }
}

public struct AnnotationAction: Codable, Equatable {
    public var id: String
    public var remove: Bool
    public var comment: String?
    public init(id: String, remove: Bool, comment: String? = nil) {
        self.id = id
        self.remove = remove
        self.comment = comment
    }
}

public struct AnnotationUpdate: Codable, Equatable {
    public var upserts: [Annotation]?
    public var deleted: [String]?
    public var positions: [String: TextPositionSelector]?
    public var comments: [String: String]?

    public init(upserts: [Annotation]? = nil, deleted: [String]? = nil) {
        self.upserts = upserts
        self.deleted = deleted
    }

    public func applying(to current: [Annotation]) -> [Annotation] {
        var result = current
        for note in upserts ?? [] {
            if let i = result.firstIndex(where: { $0.id == note.id }) { result[i] = note }
            else { result.append(note) }
        }
        for i in result.indices {
            let id = result[i].id
            if let position = positions?[id] { result[i].position = position }
            if let comment = comments?[id] { result[i].comment = comment }
        }
        let removed = Set(deleted ?? [])
        return result.filter { !removed.contains($0.id) }
    }
}

public struct AnnotationSnapshot: Codable, Equatable {
    public let docId: String
    public let annotations: [Annotation]
    public init(docId: String, annotations: [Annotation]) { self.docId = docId; self.annotations = annotations }
}

public struct CopyText: Codable, Equatable {
    public var text: String
    public var html: String?
    public var pngBase64: String?

    public init(
        text: String,
        html: String? = nil
    ) {
        self.text = text
        self.html = html
    }
}

public struct SaveImage: Codable, Equatable {
    public var filename: String
    public var mimeType: ImageMimeType
    public var base64: String

    public init(
        filename: String,
        mimeType: ImageMimeType,
        base64: String
    ) {
        self.filename = filename
        self.mimeType = mimeType
        self.base64 = base64
    }
}

public struct ExportResponse: Codable, Equatable {
    public var ok: Bool
    public var mimeType: String?
    public var base64: String?
    public var error: String?

    public init(
        ok: Bool,
        mimeType: String? = nil,
        base64: String? = nil,
        error: String? = nil
    ) {
        self.ok = ok
        self.mimeType = mimeType
        self.base64 = base64
        self.error = error
    }
}

public struct ExportChunk: Codable, Equatable {
    public var index: Int
    public var base64: String

    public init(
        index: Int,
        base64: String
    ) {
        self.index = index
        self.base64 = base64
    }
}

public struct ExportComplete: Codable, Equatable {
    public var chunkCount: Int
    public var mimeType: String

    public init(
        chunkCount: Int,
        mimeType: String
    ) {
        self.chunkCount = chunkCount
        self.mimeType = mimeType
    }
}

private enum EnvelopeKey: String, CodingKey { case type, payload, requestId }

public enum NativeToWebMessage: Codable, Equatable {
    case renderDocument(RenderDocument)
    case updateDocument(UpdateDocument)
    case setPreferences(RenderPreferences)
    case setViewMode(SetViewMode)
    case setRemarkMode(SetRemarkMode)
    case search(Search)
    case scrollToHeading(Heading)
    case annotationsDidChange(AnnotationSnapshot)
    case annotationAction(AnnotationAction)
    case reloadLocalAssets
    case prepareToPrint
    case exportRequest(requestId: String, ExportRequest)

    public init(from decoder: Decoder) throws {
        let box = try decoder.container(keyedBy: EnvelopeKey.self)
        switch try box.decode(String.self, forKey: .type) {
        case "renderDocument":
            self = .renderDocument(try box.decode(RenderDocument.self, forKey: .payload))
        case "updateDocument":
            self = .updateDocument(try box.decode(UpdateDocument.self, forKey: .payload))
        case "setPreferences":
            self = .setPreferences(try box.decode(RenderPreferences.self, forKey: .payload))
        case "setViewMode":
            self = .setViewMode(try box.decode(SetViewMode.self, forKey: .payload))
        case "setRemarkMode":
            self = .setRemarkMode(try box.decode(SetRemarkMode.self, forKey: .payload))
        case "search":
            self = .search(try box.decode(Search.self, forKey: .payload))
        case "annotationsDidChange": self = .annotationsDidChange(try box.decode(AnnotationSnapshot.self, forKey: .payload))
        case "annotationAction":
            self = .annotationAction(try box.decode(AnnotationAction.self, forKey: .payload))
        case "scrollToHeading":
            self = .scrollToHeading(try box.decode(Heading.self, forKey: .payload))
        case "prepareToPrint": self = .prepareToPrint
        case "reloadLocalAssets":
            self = .reloadLocalAssets
        case "exportRequest":
            self = .exportRequest(requestId: try box.decode(String.self, forKey: .requestId), try box.decode(ExportRequest.self, forKey: .payload))
        default:
            throw DecodingError.dataCorruptedError(forKey: .type, in: box, debugDescription: "Unknown message type")
        }
    }

    public func encode(to encoder: Encoder) throws {
        var box = encoder.container(keyedBy: EnvelopeKey.self)
        switch self {
        case .renderDocument(let payload):
            try box.encode("renderDocument", forKey: .type)
            try box.encode(payload, forKey: .payload)
        case .updateDocument(let payload):
            try box.encode("updateDocument", forKey: .type)
            try box.encode(payload, forKey: .payload)
        case .setPreferences(let payload):
            try box.encode("setPreferences", forKey: .type)
            try box.encode(payload, forKey: .payload)
        case .setViewMode(let payload):
            try box.encode("setViewMode", forKey: .type)
            try box.encode(payload, forKey: .payload)
        case .setRemarkMode(let payload):
            try box.encode("setRemarkMode", forKey: .type)
            try box.encode(payload, forKey: .payload)
        case .search(let payload):
            try box.encode("search", forKey: .type)
            try box.encode(payload, forKey: .payload)
        case .annotationsDidChange(let payload):
            try box.encode("annotationsDidChange", forKey: .type)
            try box.encode(payload, forKey: .payload)
        case .annotationAction(let payload):
            try box.encode("annotationAction", forKey: .type)
            try box.encode(payload, forKey: .payload)
        case .scrollToHeading(let payload):
            try box.encode("scrollToHeading", forKey: .type)
            try box.encode(payload, forKey: .payload)
        case .prepareToPrint: try box.encode("prepareToPrint", forKey: .type)
        case .reloadLocalAssets:
            try box.encode("reloadLocalAssets", forKey: .type)
        case .exportRequest(let id, let payload):
            try box.encode("exportRequest", forKey: .type)
            try box.encode(payload, forKey: .payload)
            try box.encode(id, forKey: .requestId)
        }
    }
}

public enum WebToNativeMessage: Codable, Equatable {
    case ready
    case tocUpdated(TocUpdate)
    case activeHeadingChanged(Heading)
    case viewModeChanged(SetViewMode)
    case scrollAnchorChanged(ScrollAnchor)
    case searchResult(SearchResult)
    case openLink(OpenLink)
    case annotationMutated(AnnotationUpdate)
    case copyText(CopyText)
    case saveImage(SaveImage)
    case exportResponse(requestId: String, ExportResponse)
    case exportChunk(requestId: String, ExportChunk)
    case exportComplete(requestId: String, ExportComplete)

    public init(from decoder: Decoder) throws {
        let box = try decoder.container(keyedBy: EnvelopeKey.self)
        switch try box.decode(String.self, forKey: .type) {
        case "ready":
            self = .ready
        case "tocUpdated":
            self = .tocUpdated(try box.decode(TocUpdate.self, forKey: .payload))
        case "viewModeChanged":
            self = .viewModeChanged(try box.decode(SetViewMode.self, forKey: .payload))
        case "activeHeadingChanged":
            self = .activeHeadingChanged(try box.decode(Heading.self, forKey: .payload))
        case "scrollAnchorChanged":
            self = .scrollAnchorChanged(try box.decode(ScrollAnchor.self, forKey: .payload))
        case "searchResult":
            self = .searchResult(try box.decode(SearchResult.self, forKey: .payload))
        case "openLink":
            self = .openLink(try box.decode(OpenLink.self, forKey: .payload))
        case "annotationMutated":
            self = .annotationMutated(try box.decode(AnnotationUpdate.self, forKey: .payload))
        case "copyText":
            self = .copyText(try box.decode(CopyText.self, forKey: .payload))
        case "saveImage":
            self = .saveImage(try box.decode(SaveImage.self, forKey: .payload))
        case "exportResponse":
            self = .exportResponse(requestId: try box.decode(String.self, forKey: .requestId), try box.decode(ExportResponse.self, forKey: .payload))
        case "exportChunk":
            self = .exportChunk(requestId: try box.decode(String.self, forKey: .requestId), try box.decode(ExportChunk.self, forKey: .payload))
        case "exportComplete":
            self = .exportComplete(requestId: try box.decode(String.self, forKey: .requestId), try box.decode(ExportComplete.self, forKey: .payload))
        default:
            throw DecodingError.dataCorruptedError(forKey: .type, in: box, debugDescription: "Unknown message type")
        }
    }

    public func encode(to encoder: Encoder) throws {
        var box = encoder.container(keyedBy: EnvelopeKey.self)
        switch self {
        case .ready:
            try box.encode("ready", forKey: .type)
        case .tocUpdated(let payload):
            try box.encode("tocUpdated", forKey: .type)
            try box.encode(payload, forKey: .payload)
        case .viewModeChanged(let payload):
            try box.encode("viewModeChanged", forKey: .type)
            try box.encode(payload, forKey: .payload)
        case .activeHeadingChanged(let payload):
            try box.encode("activeHeadingChanged", forKey: .type)
            try box.encode(payload, forKey: .payload)
        case .scrollAnchorChanged(let payload):
            try box.encode("scrollAnchorChanged", forKey: .type)
            try box.encode(payload, forKey: .payload)
        case .searchResult(let payload):
            try box.encode("searchResult", forKey: .type)
            try box.encode(payload, forKey: .payload)
        case .openLink(let payload):
            try box.encode("openLink", forKey: .type)
            try box.encode(payload, forKey: .payload)
        case .annotationMutated(let payload):
            try box.encode("annotationMutated", forKey: .type)
            try box.encode(payload, forKey: .payload)
        case .copyText(let payload):
            try box.encode("copyText", forKey: .type)
            try box.encode(payload, forKey: .payload)
        case .saveImage(let payload):
            try box.encode("saveImage", forKey: .type)
            try box.encode(payload, forKey: .payload)
        case .exportResponse(let id, let payload):
            try box.encode("exportResponse", forKey: .type)
            try box.encode(payload, forKey: .payload)
            try box.encode(id, forKey: .requestId)
        case .exportChunk(let id, let payload):
            try box.encode("exportChunk", forKey: .type)
            try box.encode(payload, forKey: .payload)
            try box.encode(id, forKey: .requestId)
        case .exportComplete(let id, let payload):
            try box.encode("exportComplete", forKey: .type)
            try box.encode(payload, forKey: .payload)
            try box.encode(id, forKey: .requestId)
        }
    }
}
