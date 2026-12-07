import Foundation

public struct WorkspaceTree: Equatable {
    public static let extensions: Set<String> = ["md", "markdown", "mdown", "mkd", "mdwn", "mdx"]
    public let url: URL
    // An empty array represents an empty directory, nil represents a file.
    public let children: [WorkspaceTree]?

    public static func load(directory: URL, includeNonMarkdown: Bool = false) throws -> WorkspaceTree {
        let keys: Set<URLResourceKey> = [.isDirectoryKey, .isRegularFileKey, .isSymbolicLinkKey]
        let entries = try FileManager.default.contentsOfDirectory(at: directory, includingPropertiesForKeys: Array(keys), options: .skipsHiddenFiles)
        var nodes: [WorkspaceTree] = []
        for url in entries where !url.lastPathComponent.hasPrefix(".") && url.lastPathComponent != "node_modules" {
            let info = try url.resourceValues(forKeys: keys)
            guard info.isSymbolicLink != true else { continue }
            if info.isDirectory == true { nodes.append(try load(directory: url, includeNonMarkdown: includeNonMarkdown)) }
            else if info.isRegularFile == true, includeNonMarkdown || extensions.contains(url.pathExtension.lowercased()) { nodes.append(Self(url: url, children: nil)) }
        }
        nodes.sort {
            if ($0.children == nil) != ($1.children == nil) { return $0.children != nil }
            return $0.url.lastPathComponent.localizedStandardCompare($1.url.lastPathComponent) == .orderedAscending
        }
        return Self(url: directory, children: nodes)
    }
}
