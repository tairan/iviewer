import AppKit
import WebKit
import iViewerCore

@MainActor
final class ExportCoordinator: NSObject {
    private var printJobs: [ObjectIdentifier: (Bool) -> Void] = [:]
    @objc nonisolated private func printFinished(
        _ operation: NSPrintOperation, success: Bool, context: UnsafeMutableRawPointer?
    ) {
        let id = ObjectIdentifier(operation)
        DispatchQueue.main.async { self.printJobs.removeValue(forKey: id)?(success) }
    }
    private final class Transfer {
        let destination: URL?
        let temporary = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        var stream: FileHandle?
        var nextIndex = 0
        let completion: (Error?) -> Void
        init(_ destination: URL?, completion: @escaping (Error?) -> Void) {
            self.destination = destination
            self.completion = completion
        }
        func append(_ encoded: String, index: Int) throws {
            guard nextIndex == index, let data = Data(base64Encoded: encoded) else {
                throw CocoaError(.fileReadCorruptFile)
            }
            if destination != nil {
                if stream == nil {
                    try Data().write(to: temporary)
                    stream = try FileHandle(forWritingTo: temporary)
                }
                try stream?.write(contentsOf: data)
            }
            nextIndex += 1
        }
        func finish(_ count: Int) throws {
            guard count == nextIndex, count > 0 else { throw CocoaError(.fileReadCorruptFile) }
            try stream?.close()
            if let destination {
                try Data(contentsOf: temporary, options: .mappedIfSafe).write(to: destination, options: .atomic)
            }
        }
        deinit { try? FileManager.default.removeItem(at: temporary) }
    }
    private var transfers: [String: Transfer] = [:]
    func request(_ format: ExportFormat, tab: ReaderTab) {
        guard let window = tab.window, tab.reader.ready else { return }
        if format == .richText {
            export(format, tab: tab, to: nil)
            return
        }
        let panel = NSSavePanel()
        panel.nameFieldStringValue = (tab.title as NSString).deletingPathExtension + "." + format.rawValue
        panel.beginSheetModal(for: window) { result in
            if result == .OK, let url = panel.url { self.export(format, tab: tab, to: url) }
        }
    }
    func export(_ format: ExportFormat, tab: ReaderTab, to destination: URL?, onSuccess: (() -> Void)? = nil) {
        guard tab.reader.ready else { return }
        let id = UUID().uuidString
        tab.exporting += 1
        transfers[id] = Transfer(destination) { [weak tab] error in
            guard let tab else { return }
            tab.exporting -= 1
            if let error {
                tab.error = error.localizedDescription
            } else if let onSuccess {
                onSuccess()
            } else if let destination {
                tab.didExport(to: destination)
            }
        }
        tab.reader.send(.exportRequest(requestId: id, .init(format: format, options: tab.preferences.values.export))) {
            error in
            if let error { self.transfers.removeValue(forKey: id)?.completion(error) }
        }
    }
    func shareItem(tab: ReaderTab, completion: @escaping (URL) -> Void) {
        if let file = tab.file { completion(file); return }
        guard tab.document != nil else { return }
        do {
            let folder = try FileManager.default.url(for: .itemReplacementDirectory, in: .userDomainMask,
                                                      appropriateFor: FileManager.default.temporaryDirectory, create: true)
            let html = folder.appendingPathComponent(tab.title + ".html")
            export(.html, tab: tab, to: html) { completion(html) }
        } catch { tab.error = error.localizedDescription }
    }
    func receive(_ event: WebToNativeMessage) {
        let id: String
        switch event {
        case .exportResponse(let key, _), .exportChunk(let key, _), .exportComplete(let key, _): id = key
        default: return
        }
        guard let transfer = transfers[id] else { return }
        do {
            switch event {
            case .exportResponse(_, let value):
                guard value.ok, let data = value.base64 else {
                    throw NSError(
                        domain: "Export", code: 1, userInfo: [NSLocalizedDescriptionKey: value.error ?? Preferences.shared.values.localized("Export failed")]
                    )
                }
                try transfer.append(data, index: 0)
                try transfer.finish(1)
            case .exportChunk(_, let value):
                try transfer.append(value.base64, index: value.index)
                return
            case .exportComplete(_, let value): try transfer.finish(value.chunkCount)
            default: return
            }
            transfers.removeValue(forKey: id)?.completion(nil)
        } catch { transfers.removeValue(forKey: id)?.completion(error) }
    }
    func printDocument(tab: ReaderTab, pdf: Bool) {
        guard let window = tab.window else { return }
        if !pdf {
            printDocument(tab: tab, to: nil)
            return
        }
        let panel = NSSavePanel()
        panel.nameFieldStringValue = (tab.title as NSString).deletingPathExtension + ".pdf"
        panel.beginSheetModal(for: window) { result in
            if result == .OK, let url = panel.url { self.printDocument(tab: tab, to: url) }
        }
    }
    func printDocument(tab: ReaderTab, to destination: URL?) {
        guard let window = tab.window else { return }
        tab.reader.send(.prepareToPrint) { error in
            guard error == nil else { return }
            let info = NSPrintInfo.shared.copy() as! NSPrintInfo
            info.paperSize =
                tab.preferences.values.export.paperSize == "Letter"
                ? NSSize(width: 612, height: 792) : NSSize(width: 595.28, height: 841.89)
            let margin = tab.preferences.values.printMargin ?? 36
            info.topMargin = margin
            info.bottomMargin = margin
            info.leftMargin = margin
            info.rightMargin = margin
            info.horizontalPagination = .fit
            let temporary = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + ".pdf")
            if destination != nil {
                info.jobDisposition = .save
                info.dictionary()[NSPrintInfo.AttributeKey.jobSavingURL] = temporary
            }
            let view = tab.reader.webView
            let printBackground = tab.preferences.values.export.printBackground
            let previousAppearance = view.appearance
            if !printBackground { view.appearance = NSAppearance(named: .aqua) }
            if #available(macOS 13.3, *) { view.configuration.preferences.shouldPrintBackgrounds = printBackground }
            let op = view.printOperation(with: info)
            op.view?.setFrameSize(info.paperSize)
            // WebKit waits for WebContent pagination on the print worker thread.
            op.canSpawnSeparateThread = true
            op.showsPrintPanel = destination == nil
            op.showsProgressPanel = destination == nil
            if destination != nil { tab.exporting += 1 }
            self.printJobs[ObjectIdentifier(op)] = { success in
                if !printBackground { view.appearance = previousAppearance }
                guard let destination else { return }
                defer {
                    tab.exporting -= 1
                    try? FileManager.default.removeItem(at: temporary)
                }
                guard success else {
                    tab.error = tab.preferences.values.localized("Unable to save the PDF.")
                    return
                }
                do {
                    try Data(contentsOf: temporary, options: .mappedIfSafe).write(to: destination, options: .atomic)
                    tab.didExport(to: destination)
                } catch { tab.error = error.localizedDescription }
            }
            op.runModal(
                for: window, delegate: self, didRun: #selector(self.printFinished(_:success:context:)), contextInfo: nil
            )
        }
    }
}
