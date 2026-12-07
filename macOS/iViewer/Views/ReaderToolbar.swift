import SwiftUI
import iViewerCore

struct ReaderToolbar: ToolbarContent {
    @ObservedObject var tab: ReaderTab
    var body: some ToolbarContent {
        ToolbarItem(id: "Open", placement: .navigation) { ReaderTool(tab: tab, tool: "Open…") }
        ToolbarItem(id: "History", placement: .navigation) { ReaderTool(tab: tab, tool: "History") }
        ToolbarItem(id: "View", placement: .principal) { ReaderTool(tab: tab, tool: "View") }
        ToolbarItem(id: "Theme") { ReaderTool(tab: tab, tool: "Theme") }
        ToolbarItem(id: "Zoom") { ReaderTool(tab: tab, tool: "Zoom") }
        ToolbarItem(id: "Review") { ReaderTool(tab: tab, tool: "Review") }
        ToolbarItem(id: "Share") { ReaderTool(tab: tab, tool: "Share") }
        ToolbarItem(id: "Export") { ReaderTool(tab: tab, tool: "Export") }
    }
}
private struct ReaderTool: View {
    @ObservedObject var tab: ReaderTab
    @ObservedObject var prefs = Preferences.shared
    let tool: String
    var body: some View {
        Group {
            switch tool {
            case "Open…": button("Open…", "folder") { WindowManager.shared.panel() }
            case "History":
                HStack(spacing: 6) {
                    button("Back", "chevron.left") { tab.history(true) }.disabled(!tab.model.canGoBack)
                    button("Forward", "chevron.right") { tab.history(false) }.disabled(!tab.model.canGoForward)
                }
            case "View":
                HStack {
                    Picker("View", selection: $tab.mode) {
                        Text("Rendered").tag(ViewMode.rendered)
                        Text("Raw").tag(ViewMode.raw)
                    }.labelsHidden().pickerStyle(.segmented)
                    if tab.hasSlidev { button("Present", "play.fill") { tab.mode = .slidev } }
                }
            case "Theme":
                Menu {
                    Button("Follow System Appearance") { prefs.values.appearance = "System" }
                    themes("Light", SettingsValues.lightThemes)
                    themes("Dark", SettingsValues.darkThemes)
                } label: {
                    Label("Theme", systemImage: "circle.lefthalf.filled")
                }
            case "Zoom":
                HStack(spacing: 6) {
                    button("Zoom Out", "minus.magnifyingglass") { tab.adjustZoom(-0.1) }
                    button("Zoom In", "plus.magnifyingglass") { tab.adjustZoom(0.1) }
                }
            case "Review":
                button("Remark Mode", tab.remark ? "highlighter.badge.ellipsis" : "highlighter") { tab.remark.toggle() }
            case "Share": ShareButton(tab: tab).frame(width: 32, height: 25).help("Share").accessibilityLabel("Share")
            case "Export":
                Menu {
                    if let file = tab.file {
                        Button("Reveal in Finder") { NSWorkspace.shared.activateFileViewerSelecting([file]) }
                        Button("Open in External Editor…") { (NSApp.delegate as? AppDelegate)?.externalEditor() }
                        Divider()
                    }
                    Button("Word (.docx)…") { tab.exports.request(.docx, tab: tab) }
                    Button("PDF…") { tab.exports.printDocument(tab: tab, pdf: true) }
                    Button("Print…") { tab.exports.printDocument(tab: tab, pdf: false) }
                    Button("Standalone HTML…") { tab.exports.request(.html, tab: tab) }
                    Button("Copy Rich Text") { tab.exports.request(.richText, tab: tab) }
                } label: {
                    Label("Export", systemImage: "square.and.arrow.down")
                }
            default: EmptyView()
            }
        }.environment(\.locale, prefs.values.locale).buttonStyle(.borderless).labelStyle(.iconOnly).disabled(
            tab.document == nil && !["Sidebar", "Open…", "Theme"].contains(tool))
    }
    private func themes(_ group: String, _ names: [String]) -> some View {
        Menu(LocalizedStringKey(group)) {
            ForEach(names, id: \.self) { name in
                Button(name) {
                    if group == "Light" { prefs.values.lightTheme = name } else { prefs.values.darkTheme = name }
                    prefs.values.appearance = group
                }
            }
        }
    }
    private func button(_ title: String, _ symbol: String, action: @escaping () -> Void) -> some View {
        Button(action: action) { Label(LocalizedStringKey(title), systemImage: symbol) }.help(LocalizedStringKey(title))
            .accessibilityLabel(LocalizedStringKey(title)).accessibilityIdentifier(title)
    }
}
private struct ShareButton: NSViewRepresentable {
    let tab: ReaderTab
    final class Target: NSObject {
        let tab: ReaderTab
        init(_ tab: ReaderTab) { self.tab = tab }
        @MainActor @objc func share(_ sender: NSButton) {
            func show(_ url: URL) {
                guard sender.window != nil else { return }
                NSSharingServicePicker(items: [url]).show(relativeTo: sender.bounds, of: sender, preferredEdge: .minY)
            }
            tab.exports.shareItem(tab: tab, completion: show)
        }
    }
    func makeCoordinator() -> Target { Target(tab) }
    func makeNSView(context: Context) -> NSButton {
        let b = NSButton(
            image: NSImage(systemSymbolName: "square.and.arrow.up", accessibilityDescription: "Share")!,
            target: context.coordinator, action: #selector(Target.share(_:)))
        b.isBordered = false
        return b
    }
    func updateNSView(_ view: NSButton, context: Context) {
        let share = tab.preferences.values.localized("Share")
        view.setAccessibilityLabel(share)
        view.toolTip = share
        view.isEnabled = tab.document != nil
    }
}
