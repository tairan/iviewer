// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "iViewerCore",
    platforms: [.macOS(.v13)],
    products: [.library(name: "iViewerCore", targets: ["iViewerCore"])],
    targets: [.target(name: "iViewerCore"), .testTarget(name: "iViewerCoreTests", dependencies: ["iViewerCore"])]
)
