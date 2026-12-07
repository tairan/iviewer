import AppKit
import Combine
import iViewerCore

@MainActor
final class ReaderTab: ObservableObject {
    let vault: SandboxVault
    let preferences: Preferences
    let reader: MarkdownWebViewCoordinator
    let exports = ExportCoordinator()
    weak var window: NSWindow?
    var openTab: ((URL, String?) -> Void)?
    var changed: (() -> Void)?
    @Published private(set) var document: RenderDocument?
    @Published private(set) var model = DocumentModel()
    @Published private(set) var tree: WorkspaceTree?
    @Published var showAllFiles = false {
        didSet {
            guard let tree else { return }
            do { try showFolder(tree.url) } catch { self.error = error.localizedDescription }
        }
    }
    @Published var sidebar = "Files"
    @Published var sidebarVisible = true
    @Published var toc: [TocItem] = []
    @Published var heading = ""
    @Published var hasSlidev = false
    private var enteredFullScreen = false
    @Published var mode = ViewMode.rendered {
        didSet {
            guard mode != oldValue else { return }
            if mode == .slidev, let window, !window.styleMask.contains(.fullScreen) {
                enteredFullScreen = true
                window.toggleFullScreen(nil)
            } else if mode != .slidev, enteredFullScreen {
                enteredFullScreen = false
                if window?.styleMask.contains(.fullScreen) == true { window?.toggleFullScreen(nil) }
            }
            reader.send(.setViewMode(.init(mode: mode)))
            if mode == .slidev { window?.makeFirstResponder(reader.webView) }
        }
    }
    @Published var remark = false { didSet { reader.send(.setRemarkMode(.init(enabled: remark))) } }
    @Published var annotations: [Annotation] = []
    @Published var missingFolder: URL?
    @Published var removed = false
    @Published var exporting = 0
    @Published var completedExport: URL?
    func didExport(to url: URL) {
        completedExport = url
        if preferences.values.revealExport { NSWorkspace.shared.activateFileViewerSelecting([url]) }
    }
    @Published var error: String?
    @Published var searchVisible = false
    @Published var query = "" { didSet { search(.find) } }
    @Published var caseSensitive = false { didSet { search(.find) } }
    @Published var matches = SearchResult(current: 0, total: 0)
    @Published var zoom: Double?
    var file: URL? { model.location?.url }
    var title: String {
        file?.lastPathComponent ?? (document == nil ? tree?.url.lastPathComponent ?? "iViewer" : preferences.values.localized("Clipboard Preview"))
    }
    private var pendingLink: (URL, String?, Bool)?
    private var watcher: FileWatcher?
    private var lease: SandboxVault.Access?
    private var directScope: URL?
    private var selectedFiles: [URL: URL] = [:]
    private let progress: ReadingProgressStore
    private let notes: AnnotationStore
    private var anchor = ScrollAnchor(sourceLine: 0, offsetRatio: 0)
    private var anchorWrite: DispatchWorkItem?
    private var subscription: AnyCancellable?
    private var noteSubscription: AnyCancellable?
    private var appliedPreferences: RenderPreferences?

    init(vault: SandboxVault, preferences: Preferences = .shared, notes: AnnotationStore = AnnotationStore()) {
        self.notes = notes
        self.progress = ReadingProgressStore(defaults: preferences.defaults)
        self.vault = vault
        self.preferences = preferences
        reader = MarkdownWebViewCoordinator(vault: vault)
        reader.receive = { [weak self] in self?.receive($0) }
        reader.failed = { [weak self] in self?.error = $0.localizedDescription }
        reader.assets.missingFolderPermission = { [weak self] in self?.missingFolder = $0 }
        noteSubscription = NotificationCenter.default.publisher(for: AnnotationStore.didChange)
            .receive(on: DispatchQueue.main).sink { [weak self] event in
                guard let self, let file = self.file, let change = event.object as? AnnotationStore.Change,
                      notes.includes(change, document: file), let id = self.document?.docId else { return }
                do {
                    self.annotations = try notes.load(for: file).sorted { ($0.position.start, $0.id) < ($1.position.start, $1.id) }
                    self.reader.send(.annotationsDidChange(.init(docId: id, annotations: self.annotations)))
                } catch { self.error = error.localizedDescription }
            }
        subscription = preferences.$values.dropFirst().sink { [weak self] value in
            DispatchQueue.main.async {
                guard let self else { return }
                self.applyPreferences()
                if value.autoReload != (self.watcher != nil) { self.watch() }
            }
        }
    }
    func openSelected(_ url: URL) {
        let scoped = url.startAccessingSecurityScopedResource()
        defer { if scoped { url.stopAccessingSecurityScopedResource() } }
        do {
            if try url.resourceValues(forKeys: [.isDirectoryKey]).isDirectory == true {
                try vault.add(folder: url)
                try showFolder(url)
                NSDocumentController.shared.noteNewRecentDocumentURL(url)
                changed?()
            } else {
                selectedFiles[url.standardizedFileURL] = url
                try navigate(.init(url: url))
            }
        } catch { self.error = error.localizedDescription }
    }
    func showFolder(_ url: URL) throws {
        guard let grant = vault.startAccessing(url: url) else { throw URLError(.noPermissionsToReadFile) }
        defer { vault.stopAccessing(grant) }
        tree = try WorkspaceTree.load(directory: grant.url, includeNonMarkdown: showAllFiles)
        sidebar = "Files"
        sidebarVisible = true
    }
    func select(_ url: URL, slug: String? = nil, newTab: Bool = false) {
        guard WorkspaceTree.extensions.contains(url.pathExtension.lowercased()) else { return }
        guard url == file || vault.canAccess(url: url) else {
            if let file, let folder = vault.missingDirectoryFor(assetURL: url, documentURL: file) {
                missingFolder = folder
                pendingLink = (url, slug, newTab)
            } else {
                error = preferences.values.localized("This document is missing or outside the authorized folders.")
            }
            return
        }
        if newTab {
            openTab?(url, slug)
        } else {
            do { try navigate(.init(url: url, anchor: slug)) } catch { self.error = error.localizedDescription }
        }
    }
    func history(_ back: Bool) {
        guard let dest = back ? model.backDestination : model.forwardDestination else { return }
        do { try navigate(dest, history: back) } catch { self.error = error.localizedDescription }
    }
    private func navigate(_ dest: DocumentModel.Location, history: Bool? = nil) throws {
        guard WorkspaceTree.extensions.contains(dest.url.pathExtension.lowercased()) else {
            throw CocoaError(.fileReadUnsupportedScheme)
        }
        let grant = vault.startAccessing(url: dest.url)
        let selected = selectedFiles[dest.url.standardizedFileURL]
        guard grant != nil || selected != nil || file == dest.url else { throw URLError(.noPermissionsToReadFile) }
        let scope = selected.flatMap { $0.startAccessingSecurityScopedResource() ? $0 : nil }
        var next = model
        do {
            if let history {
                if history { try next.goBack() } else { try next.goForward() }
            } else {
                try next.navigate(to: dest)
            }
        } catch {
            if let grant { vault.stopAccessing(grant) }
            scope?.stopAccessingSecurityScopedResource()
            throw error
        }
        if file == dest.url {
            if let grant { vault.stopAccessing(grant) }
            scope?.stopAccessingSecurityScopedResource()
            model = next
            reader.send(.scrollToHeading(.init(slug: dest.anchor ?? "")))
            return
        }
        finishReading()
        lease = grant
        directScope = scope
        model = next
        let saved = progress.progress(for: dest.url)
        zoom = saved?.zoom
        anchor = saved?.anchor ?? .init(sourceLine: 0, offsetRatio: 0)
        do { annotations = try notes.load(for: dest.url).sorted { $0.position.start < $1.position.start } } catch {
            annotations = []
            self.error = error.localizedDescription
        }
        document = RenderDocument(
            docId: UUID().uuidString, path: dest.url.path, baseDir: dest.url.deletingLastPathComponent().path,
            markdown: next.markdown, scrollState: saved?.anchor, annotations: annotations)
        reader.assets.documentURL = dest.url
        if tree.map({ dest.url.path.hasPrefix($0.url.path + "/") }) != true {
            tree = nil
            let parent = dest.url.deletingLastPathComponent()
            if vault.canAccess(url: parent) {
                do { try showFolder(parent) } catch { self.error = error.localizedDescription }
            }
        }
        resetView()
        watch()
        NSDocumentController.shared.noteNewRecentDocumentURL(dest.url)
        changed?()
    }
    func clipboard(_ text: String) {
        finishReading()
        model = DocumentModel()
        annotations = []
        zoom = nil
        tree = nil
        document = .init(docId: UUID().uuidString, path: "", baseDir: "", markdown: text)
        anchor = .init(sourceLine: 0, offsetRatio: 0)
        reader.assets.documentURL = nil
        resetView()
        changed?()
    }
    private func resetView() {
        reader.documentID = document?.docId
        missingFolder = nil
        pendingLink = nil
        completedExport = nil
        removed = false
        heading = ""
        toc = []
        hasSlidev = false
        mode = .rendered
        closeSearch()
        render()
    }
    private func render() {
        guard var document else { return }
        document.annotations = annotations
        document.scrollState = anchor
        applyPreferences()
        reader.send(.renderDocument(document))
        if let slug = model.location?.anchor { reader.send(.scrollToHeading(.init(slug: slug))) }
        if mode != .rendered { reader.send(.setViewMode(.init(mode: mode))) }
        reader.send(.setRemarkMode(.init(enabled: remark)))
    }
    func applyPreferences() {
        let dark =
            (window?.effectiveAppearance ?? NSApp.effectiveAppearance).bestMatch(from: [.darkAqua, .aqua]) == .darkAqua
        let value = preferences.values.resolved(dark: dark, zoom: zoom)
        if reader.ready, appliedPreferences != value {
            appliedPreferences = value
            reader.send(.setPreferences(value))
        }
        if #available(macOS 13.3, *) {
            reader.webView.configuration.preferences.shouldPrintBackgrounds = preferences.values.export.printBackground
        }
    }
    func adjustZoom(_ delta: Double?) {
        zoom = delta.map { min(2, max(0.5, (zoom ?? preferences.values.render.zoom) + $0)) }
        applyPreferences()
        saveProgress()
    }
    func search(_ action: SearchAction) {
        reader.send(.search(.init(query: query, caseSensitive: caseSensitive, action: action)))
    }
    func closeSearch() {
        searchVisible = false
        search(.clear)
    }
    private func reloadIfChanged() {
        guard let file, selectedFiles[file.standardizedFileURL] != nil || vault.canAccess(url: file) else { return }
        do {
            try model.reload()
            removed = false
            guard document?.markdown != model.markdown else { return }
            document?.markdown = model.markdown
            if let doc = document { reader.send(.updateDocument(.init(docId: doc.docId, markdown: doc.markdown))) }
        } catch { self.error = error.localizedDescription }
    }
    private func watch() {
        watcher?.stop()
        watcher = nil
        guard let file, preferences.values.autoReload,
            selectedFiles[file.standardizedFileURL] != nil || vault.canAccess(url: file)
        else { return }
        do {
            watcher = try FileWatcher(url: file) { [weak self] event in
                DispatchQueue.main.async {
                    guard let self, self.file == file, self.preferences.values.autoReload else { return }
                    if event == .deletedOrRenamed {
                        self.removed = true
                        return
                    }
                    self.reloadIfChanged()
                }
            }
            reloadIfChanged()
        } catch let error as CocoaError where [.fileNoSuchFile, .fileReadNoSuchFile].contains(error.code) {
            removed = true
        } catch { self.error = error.localizedDescription }
    }
    func authorize(_ folder: URL) throws {
        try vault.add(folder: folder)
        try showFolder(folder)
        permissionsChanged()
    }
    func permissionsChanged() {
        if let tree, !vault.canAccess(url: tree.url) { self.tree = nil }
        if let file, selectedFiles[file.standardizedFileURL] == nil {
            if let lease { vault.stopAccessing(lease) }
            lease = vault.startAccessing(url: file)
            if lease == nil {
                watcher?.stop()
                watcher = nil
            } else if watcher == nil {
                watch()
            }
        }
        reader.assets.resetPermissions()
        if let missingFolder, vault.canAccess(url: missingFolder) { self.missingFolder = nil }
        reader.send(.reloadLocalAssets)
        if let (url, slug, newTab) = pendingLink, vault.canAccess(url: url) {
            pendingLink = nil
            select(url, slug: slug, newTab: newTab)
        }
    }
    func dismissPermission() {
        missingFolder = nil
        pendingLink = nil
    }
    private func link(_ link: OpenLink) {
        guard let parts = URLComponents(string: link.href) else { return }
        if let scheme = parts.scheme?.lowercased() {
            if ["https", "http"].contains(scheme), let url = parts.url { NSWorkspace.shared.open(url) }
            return
        }
        guard parts.host == nil, !parts.path.hasPrefix("/"), !parts.path.contains("\0"), let file else { return }
        select(
            parts.path.isEmpty ? file : file.deletingLastPathComponent().appendingPathComponent(parts.path),
            slug: parts.fragment, newTab: link.openInNewTab)
    }
    private func receive(_ event: WebToNativeMessage) {
        switch event {
        case .ready:
            appliedPreferences = nil
            render()
        case .tocUpdated(let update):
            toc = update.items
            hasSlidev = update.hasSlidev
        case .activeHeadingChanged(let value): heading = value.slug
        case .viewModeChanged(let value): if mode != value.mode { mode = value.mode }
        case .scrollAnchorChanged(let value):
            anchor = value
            anchorWrite?.cancel()
            let work = DispatchWorkItem { [weak self] in self?.saveProgress() }
            anchorWrite = work
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.3, execute: work)
        case .searchResult(let value): matches = value
        case .openLink(let value): link(value)
        case .annotationMutated(let value):
            if let file {
                do { try notes.apply(value, for: file) } catch { self.error = error.localizedDescription }
            } else {
                annotations = value.applying(to: annotations).sorted { $0.position.start < $1.position.start }
            }
        case .copyText(let value): Self.copy(value)
        case .saveImage(let value):
            if let bytes = Data(base64Encoded: value.base64) {
                save(bytes, name: (value.filename as NSString).lastPathComponent)
            }
        case .exportResponse, .exportChunk, .exportComplete: exports.receive(event)
        }
    }
    static func copy(_ value: CopyText) {
        let board = NSPasteboard.general
        board.clearContents()
        board.setString(value.text, forType: .string)
        if let html = value.html { board.setString(html, forType: .html) }
        if let png = value.pngBase64.flatMap({ Data(base64Encoded: $0) }) { board.setData(png, forType: .png) }
    }
    func save(_ bytes: Data, name: String) {
        guard let window else { return }
        let panel = NSSavePanel()
        panel.nameFieldStringValue = name
        panel.beginSheetModal(for: window) { [weak self] result in
            guard result == .OK, let url = panel.url else { return }
            do { try bytes.write(to: url, options: .atomic) } catch { self?.error = error.localizedDescription }
        }
    }
    var review: String { AnnotationStore.reviewMarkdown(annotations, document: file ?? URL(fileURLWithPath: title), locale: preferences.values.effectiveLanguage) }
    func clearCache() {
        annotations = []
        reader.webView.reload()
    }
    func saveProgress() {
        guard let file else { return }
        try? progress.save(.init(anchor: anchor, zoom: zoom ?? preferences.values.render.zoom), for: file)
    }
    func finishReading() {
        anchorWrite?.cancel()
        saveProgress()
        watcher?.stop()
        watcher = nil
        if let lease {
            vault.stopAccessing(lease)
            self.lease = nil
        }
        directScope?.stopAccessingSecurityScopedResource()
        directScope = nil
    }
}
