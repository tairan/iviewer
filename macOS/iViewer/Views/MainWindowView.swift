import SwiftUI
import WebKit
import iViewerCore

struct MainWindowView: View {
    @ObservedObject var tab: ReaderTab
    @ObservedObject private var prefs = Preferences.shared
    @Environment(\.colorScheme) var colorScheme
    @State private var columns = NavigationSplitViewVisibility.all
    var body: some View {
        NavigationSplitView(columnVisibility: $columns) {
            SidebarView(tab: tab).navigationSplitViewColumnWidth(min: 160, ideal: 215, max: 360)
        } detail: {
            VStack(spacing: 0) {
                if let folder = tab.missingFolder {
                    HStack {
                        Text("Folder access needed to load local images and links in \(folder.lastPathComponent)")
                        Spacer()
                        Button("Authorize Folder…") { WindowManager.shared.authorize(for: tab, folder: folder) }
                        Button {
                            tab.dismissPermission()
                        } label: {
                            Image(systemName: "xmark")
                        }.accessibilityLabel("Dismiss")
                    }.padding(10).background(.regularMaterial)
                }
                if tab.exporting > 0 { ProgressView("Exporting…").controlSize(.small).padding(6) }
                if let url = tab.completedExport {
                    HStack {
                        Text("Exported \(url.lastPathComponent)")
                        Spacer()
                        Button("Reveal in Finder") { NSWorkspace.shared.activateFileViewerSelecting([url]) }
                        Button { tab.completedExport = nil } label: { Image(systemName: "xmark") }.accessibilityLabel("Dismiss")
                    }.padding(8).background(.regularMaterial)
                }
                if tab.removed {
                    Text("This file was moved or deleted. Its last contents are still available here.").frame(
                        maxWidth: .infinity
                    ).padding(8).background(.regularMaterial)
                }
                if tab.document == nil {
                    welcome
                } else {
                    HStack(spacing: 0) {
                        ZStack(alignment: .topTrailing) {
                            MarkdownWebView(coordinator: tab.reader)
                            if tab.searchVisible { SearchBar(tab: tab).padding(10) }
                        }
                        if tab.remark {
                            Divider()
                            ReviewDrawer(tab: tab).frame(width: 240)
                        }
                    }
                }
            }
        }
        .toolbar { ReaderToolbar(tab: tab) }
        .onChange(of: tab.sidebarVisible) { columns = $0 ? .all : .detailOnly }
        .onChange(of: columns) { tab.sidebarVisible = $0 != .detailOnly }
        .onChange(of: colorScheme) { _ in tab.applyPreferences() }
        .environment(\.locale, prefs.values.locale)
        .dropDestination(for: URL.self) { urls, _ in
            guard urls.contains(where: \.isFileURL) else { return false }
            WindowManager.shared.open(urls, in: tab.window as? ReaderWindow)
            return true
        }
        .alert("iViewer", isPresented: Binding(get: { tab.error != nil }, set: { if !$0 { tab.error = nil } })) {
            Button("OK") { tab.error = nil }
        } message: {
            Text(tab.error ?? "")
        }
    }
    private var welcome: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text(tab.tree?.url.lastPathComponent ?? "iViewer").font(.largeTitle.bold())
            HStack {
                Button("Open File…") { WindowManager.shared.panel(folders: false) }
                Button("Open Folder…") { WindowManager.shared.panel(files: false) }
            }
            Button("Preview from Clipboard") { WindowManager.shared.clipboard() }
            let recent = NSDocumentController.shared.recentDocumentURLs
            if !recent.isEmpty {
                Divider()
                Text("Recent Files").font(.headline)
                ScrollView {
                    VStack(alignment: .leading, spacing: 8) {
                        ForEach(recent, id: \.self) { url in
                            Button(url.lastPathComponent) { WindowManager.shared.open([url]) }.help(url.path)
                        }
                    }.frame(maxWidth: .infinity, alignment: .leading)
                }.frame(maxHeight: 180)
            }
        }.buttonStyle(.link).padding(32).frame(maxWidth: 440).frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}

extension TocItem { fileprivate var branches: [TocItem]? { children.isEmpty ? nil : children } }
struct SidebarView: View {
    @ObservedObject var tab: ReaderTab
    var body: some View {
        VStack {
            Picker("Sidebar", selection: $tab.sidebar) {
                Text("Files").tag("Files")
                Text("Outline").tag("Outline")
            }.pickerStyle(.segmented).labelsHidden().padding([.top, .horizontal], 10)
            if tab.sidebar == "Files" {
                if tab.tree != nil {
                    Toggle("Show All Files", isOn: $tab.showAllFiles).toggleStyle(.button).controlSize(.small)
                }
                List(tab.tree?.children ?? [], id: \.url, children: \.children) { item in
                    Group {
                        if item.children != nil {
                            Label(item.url.lastPathComponent, systemImage: "folder")
                        } else if !WorkspaceTree.extensions.contains(item.url.pathExtension.lowercased()) {
                            Label(item.url.lastPathComponent, systemImage: "doc")
                        } else {
                            Button {
                                tab.select(item.url, newTab: NSEvent.modifierFlags.contains(.command))
                            } label: {
                                Label(item.url.lastPathComponent, systemImage: "doc.text").frame(
                                    maxWidth: .infinity, alignment: .leading
                                ).contentShape(Rectangle())
                            }.buttonStyle(.plain).foregroundStyle(
                                item.url == tab.file ? Color.accentColor : Color.primary)
                        }
                    }.contextMenu {
                        if item.children != nil || WorkspaceTree.extensions.contains(item.url.pathExtension.lowercased()) {
                            Button("Open in New Tab") {
                                if item.children == nil {
                                    tab.select(item.url, newTab: true)
                                } else {
                                    let next = WindowManager.shared.create(after: tab.window as? ReaderWindow)
                                    do {
                                        try next.readerTab.showFolder(item.url)
                                        next.updateDocument()
                                    } catch { next.readerTab.error = error.localizedDescription }
                                }
                            }
                        }
                        Button("Reveal in Finder") { NSWorkspace.shared.activateFileViewerSelecting([item.url]) }
                        Button("Copy Path") { ReaderTab.copy(.init(text: item.url.path)) }
                    }
                }
            } else {
                List(tab.toc, id: \.slug, children: \.branches) { item in
                    Button(item.title) { tab.reader.send(.scrollToHeading(.init(slug: item.slug))) }
                        .buttonStyle(.plain).foregroundStyle(
                            tab.heading == item.slug ? Color.accentColor : Color.primary)
                }
            }
        }.background(.regularMaterial)
    }
}

private struct SearchBar: View {
    @ObservedObject var tab: ReaderTab
    var body: some View {
        HStack(spacing: 6) {
            FindField(tab: tab).frame(width: 155, height: 24)
            Text("\(tab.matches.current) / \(tab.matches.total)").monospacedDigit().foregroundStyle(.secondary)
            Toggle("Aa", isOn: $tab.caseSensitive).toggleStyle(.button).help("Case sensitive")
            Button {
                tab.search(.prev)
            } label: {
                Image(systemName: "chevron.up")
            }.help("Previous match")
            Button {
                tab.search(.next)
            } label: {
                Image(systemName: "chevron.down")
            }.help("Next match")
            Button {
                tab.closeSearch()
            } label: {
                Image(systemName: "xmark")
            }.help("Close search")
        }.controlSize(.small).padding(8).background(.regularMaterial, in: RoundedRectangle(cornerRadius: 8)).shadow(
            radius: 3)
    }
}
private struct FindField: NSViewRepresentable {
    let tab: ReaderTab
    final class Delegate: NSObject, NSTextFieldDelegate {
        let tab: ReaderTab
        init(_ tab: ReaderTab) { self.tab = tab }
        func controlTextDidChange(_ obj: Notification) {
            if let field = obj.object as? NSTextField { tab.query = field.stringValue }
        }
        func control(_ control: NSControl, textView: NSTextView, doCommandBy command: Selector) -> Bool {
            if command == #selector(NSResponder.cancelOperation(_:)) {
                tab.closeSearch()
                return true
            }
            if command == #selector(NSResponder.insertNewline(_:))
                || command == #selector(NSResponder.insertLineBreak(_:))
            {
                tab.search(NSEvent.modifierFlags.contains(.shift) ? .prev : .next)
                return true
            }
            return false
        }
    }
    func makeCoordinator() -> Delegate { Delegate(tab) }
    func makeNSView(context: Context) -> NSTextField {
        let field = NSTextField()
        field.placeholderString = tab.preferences.values.localized("Find in document")
        field.delegate = context.coordinator
        field.stringValue = tab.query
        DispatchQueue.main.async {
            field.window?.makeFirstResponder(field)
            field.selectText(nil)
            tab.search(.find)
        }
        return field
    }
    func updateNSView(_ field: NSTextField, context: Context) { field.placeholderString = tab.preferences.values.localized("Find in document") }
}
private struct ReviewCommentField: View {
    let tab: ReaderTab
    let note: Annotation
    @State private var draft = ""
    @FocusState private var editing: Bool
    private func save() {
        let text = draft.trimmingCharacters(in: .whitespacesAndNewlines)
        if text.isEmpty { draft = note.comment }
        else if text != note.comment { tab.reader.send(.annotationAction(.init(id: note.id, remove: false, comment: text))) }
    }
    var body: some View {
        TextField("Edit comment", text: $draft, axis: .vertical).focused($editing)
            .onAppear { draft = note.comment }.onChange(of: note.comment) { draft = $0 }
            .onSubmit { save() }.onChange(of: editing) { if !$0 { save() } }
    }
}
private struct ReviewDrawer: View {
    @ObservedObject var tab: ReaderTab
    var body: some View {
        VStack(alignment: .leading) {
            Text("Review").font(.headline)
            List(tab.annotations, id: \.id) { note in
                VStack(alignment: .leading, spacing: 6) {
                    Button(note.quote.exact) { tab.reader.send(.annotationAction(.init(id: note.id, remove: false))) }
                        .buttonStyle(.link)
                    ReviewCommentField(tab: tab, note: note)
                    Button("Delete", role: .destructive) {
                        tab.reader.send(.annotationAction(.init(id: note.id, remove: true)))
                    }.buttonStyle(.link)
                }.padding(.vertical, 4)
            }
            Button("Copy Review Markdown") { ReaderTab.copy(.init(text: tab.review)) }
            Button("Export Review Markdown…") { tab.save(Data(tab.review.utf8), name: "Review.md") }
        }.padding(12)
    }
}
