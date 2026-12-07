import SwiftUI
import WebKit
import iViewerCore

struct MarkdownWebView: NSViewRepresentable {
    let coordinator: MarkdownWebViewCoordinator
    func makeNSView(context: Context) -> WKWebView { coordinator.webView }
    func updateNSView(_ view: WKWebView, context: Context) {}
}

private final class DocumentDropWebView: WKWebView {
    private func files(_ sender: NSDraggingInfo) -> [URL] {
        sender.draggingPasteboard.readObjects(forClasses: [NSURL.self], options: [.urlReadingFileURLsOnly: true])
            as? [URL] ?? []
    }
    override func draggingEntered(_ sender: NSDraggingInfo) -> NSDragOperation {
        files(sender).isEmpty ? super.draggingEntered(sender) : .copy
    }
    override func draggingUpdated(_ sender: NSDraggingInfo) -> NSDragOperation {
        files(sender).isEmpty ? super.draggingUpdated(sender) : .copy
    }
    override func performDragOperation(_ sender: NSDraggingInfo) -> Bool {
        let urls = files(sender)
        guard !urls.isEmpty else { return super.performDragOperation(sender) }
        WindowManager.shared.open(urls, in: window as? ReaderWindow)
        return true
    }
}

@MainActor
final class MarkdownWebViewCoordinator: NSObject, WKNavigationDelegate, WKScriptMessageHandler {
    static let entry = URL(string: "iviewer-app://bundle/index.html")!
    let webView: WKWebView
    let assets: LocalAssetSchemeHandler
    var documentID: String?
    private(set) var ready = false
    var receive: ((WebToNativeMessage) -> Void)?
    var failed: ((Error) -> Void)?

    init(vault: SandboxVault) {
        assets = LocalAssetSchemeHandler(vault: vault)
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.setURLSchemeHandler(
            AppBundleSchemeHandler(root: Bundle.main.resourceURL!.appendingPathComponent("WebApp")),
            forURLScheme: "iviewer-app")
        config.setURLSchemeHandler(assets, forURLScheme: "iviewer-local")
        webView = DocumentDropWebView(frame: .zero, configuration: config)
        super.init()
        config.userContentController.add(WeakHandler(self), name: "iviewerBridge")
        webView.navigationDelegate = self
        let rule = #"[{"trigger":{"url-filter":"^https?://.*"},"action":{"type":"block"}}]"#
        WKContentRuleListStore.default().compileContentRuleList(
            forIdentifier: "iViewer.offline", encodedContentRuleList: rule
        ) { [weak self] list, error in
            guard let self else { return }
            guard let list else {
                self.failed?(error ?? URLError(.cannotLoadFromNetwork))
                return
            }
            config.userContentController.add(list)
            self.webView.load(URLRequest(url: Self.entry))
        }
    }
    private final class WeakHandler: NSObject, WKScriptMessageHandler {
        weak var owner: MarkdownWebViewCoordinator?
        init(_ owner: MarkdownWebViewCoordinator) { self.owner = owner }
        func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
            owner?.userContentController(controller, didReceive: message)
        }
    }
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, message.frameInfo.request.url == Self.entry,
            JSONSerialization.isValidJSONObject(message.body),
            let bytes = try? JSONSerialization.data(withJSONObject: message.body),
            let event = try? JSONDecoder().decode(WebToNativeMessage.self, from: bytes)
        else { return }
        switch event {
        case .ready: ready = true
        case .exportChunk, .exportComplete, .exportResponse: break
        default:
            guard (message.body as? [String: Any])?["docId"] as? String == documentID else { return }
        }
        receive?(event)
    }
    func send(_ message: NativeToWebMessage, completion: ((Error?) -> Void)? = nil) {
        guard ready else { return }
        do {
            let object = try JSONSerialization.jsonObject(with: JSONEncoder().encode(message))
            webView.callAsyncJavaScript(
                "await window.__IVIEWER__.dispatch(message); return true", arguments: ["message": object], in: nil,
                in: .page
            ) { [weak self] result in
                if case .failure(let error) = result {
                    self?.failed?(error)
                    completion?(error)
                } else {
                    completion?(nil)
                }
            }
        } catch {
            failed?(error)
            completion?(error)
        }
    }
    func webView(
        _ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
        decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
    ) {
        let url = action.request.url
        if action.navigationType == .linkActivated, let url, ["http", "https"].contains(url.scheme?.lowercased()) {
            NSWorkspace.shared.open(url)
        }
        decisionHandler(url == Self.entry && action.targetFrame?.isMainFrame == true ? .allow : .cancel)
    }
    func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) { ready = false }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        failed?(error)
    }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        ready = false
        webView.load(URLRequest(url: Self.entry))
    }
}
