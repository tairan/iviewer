import AppKit
import UniformTypeIdentifiers
import WebKit
import iViewerCore

@MainActor
class FileSchemeHandler: NSObject, WKURLSchemeHandler {
    struct Resource {
        let file: URL
        var release: () -> Void = {}
        var isDrawio = false
        var validate: (FileHandle) -> Bool = { _ in true }
    }
    private var streams: [ObjectIdentifier: Task<Void, Never>] = [:]

    func resource(for url: URL) throws -> Resource { throw URLError(.unsupportedURL) }

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        let id = ObjectIdentifier(task)
        streams[id] = Task { @MainActor in
            defer { streams[id] = nil }
            guard !Task.isCancelled, let url = task.request.url else { return }
            do {
                let resource = try resource(for: url)
                defer { resource.release() }
                let handle = try FileHandle(forReadingFrom: resource.file)
                defer { try? handle.close() }
                guard resource.validate(handle) else { throw URLError(.noPermissionsToReadFile) }
                var info = stat()
                guard fstat(handle.fileDescriptor, &info) == 0, info.st_mode & S_IFMT == S_IFREG else {
                    throw URLError(.fileIsDirectory)
                }
                if resource.isDrawio {
                    let xml = try DocumentModel.decode(handle.readToEnd() ?? Data())
                    let rendered = try await webView.callAsyncJavaScript("return await window.__IVIEWER__.renderDrawioImage(xml, assetURL)",
                        arguments: ["xml": xml, "assetURL": url.absoluteString], in: nil, contentWorld: .page)
                    guard !Task.isCancelled else { return }
                    guard let svg = rendered as? String else { throw CocoaError(.fileReadCorruptFile) }
                    let data = Data(svg.utf8)
                    task.didReceive(HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: [
                        "Content-Type": "image/svg+xml", "Access-Control-Allow-Origin": "*", "Cache-Control": "no-store"])!)
                    task.didReceive(data)
                    task.didFinish()
                    return
                }
                let ext = resource.file.pathExtension.lowercased()
                let known = [
                    "js": "text/javascript", "mjs": "text/javascript", "css": "text/css", "html": "text/html",
                    "wasm": "application/wasm", "woff2": "font/woff2", "woff": "font/woff", "ttf": "font/ttf",
                    "svg": "image/svg+xml", "png": "image/png",
                ]
                let mime = known[ext] ?? UTType(filenameExtension: ext)?.preferredMIMEType ?? "application/octet-stream"
                task.didReceive(
                    HTTPURLResponse(
                        url: url, statusCode: 200, httpVersion: nil,
                        headerFields: [
                            "Content-Type": mime, "Content-Length": String(info.st_size),
                            "Access-Control-Allow-Origin": "*", "Cache-Control": "no-store",
                        ])!)
                while !Task.isCancelled, let bytes = try handle.read(upToCount: 256 * 1024), !bytes.isEmpty {
                    task.didReceive(bytes)
                    await Task.yield()
                }
                if !Task.isCancelled { task.didFinish() }
            } catch let error as URLError where error.code == .noPermissionsToReadFile {
                task.didReceive(
                    HTTPURLResponse(
                        url: url, statusCode: 403, httpVersion: nil,
                        headerFields: ["Cache-Control": "no-store", "Access-Control-Allow-Origin": "*"])!)
                task.didFinish()
            } catch { if !Task.isCancelled { task.didFailWithError(error) } }
        }
    }
    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {
        streams.removeValue(forKey: ObjectIdentifier(task))?.cancel()
    }
}

final class AppBundleSchemeHandler: FileSchemeHandler {
    let root: URL
    init(root: URL) { self.root = root.resolvingSymlinksInPath().standardizedFileURL }
    override func resource(for url: URL) throws -> Resource {
        guard url.host == "bundle", let path = URLComponents(url: url, resolvingAgainstBaseURL: false)?.path,
            !path.contains("\0"), !path.split(separator: "/").contains("..")
        else { throw URLError(.badURL) }
        let file = root.appendingPathComponent(path).resolvingSymlinksInPath().standardizedFileURL
        guard file.path.hasPrefix(root.path + "/") else { throw URLError(.noPermissionsToReadFile) }
        return Resource(file: file)
    }
}

final class LocalAssetSchemeHandler: FileSchemeHandler {
    let vault: SandboxVault
    var documentURL: URL? { didSet { reported.removeAll() } }
    var missingFolderPermission: ((URL) -> Void)?
    private var reported: Set<URL> = []
    init(vault: SandboxVault) { self.vault = vault }
    func resetPermissions() { reported.removeAll() }
    override func resource(for url: URL) throws -> Resource {
        guard url.host == "asset", let documentURL,
            let path = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.first(where: {
                $0.name == "path"
            })?.value,
            path.hasPrefix("/"), !path.contains("\0"), !path.split(separator: "/").contains("..")
        else { throw URLError(.noPermissionsToReadFile) }
        let file = URL(fileURLWithPath: path)
        let drawio = file.pathExtension.lowercased() == "drawio"
        guard let lease = vault.startAccessing(url: file) else {
            let folder = vault.missingDirectoryFor(assetURL: file, documentURL: documentURL) ?? file.deletingLastPathComponent()
            if reported.insert(folder).inserted {
                missingFolderPermission?(folder)
            }
            throw URLError(.noPermissionsToReadFile)
        }
        guard drawio || UTType(filenameExtension: file.pathExtension)?.conforms(to: .image) == true else {
            vault.stopAccessing(lease)
            throw URLError(.noPermissionsToReadFile)
        }
        return Resource(
            file: lease.url, release: { self.vault.stopAccessing(lease) }, isDrawio: drawio,
            validate: { handle in
                var path = [CChar](repeating: 0, count: Int(MAXPATHLEN))
                guard fcntl(handle.fileDescriptor, F_GETPATH, &path) == 0 else { return false }
                let opened = URL(fileURLWithPath: String(cString: path))
                let validType = drawio ? opened.pathExtension.lowercased() == "drawio" : UTType(filenameExtension: opened.pathExtension)?.conforms(to: .image) == true
                return validType && self.vault.canAccess(url: opened)
            })
    }
}
