import AppKit
import Combine
import iViewerCore

struct SettingsValues: Codable, Equatable {
    var language = "System"
    var autoReload = true
    var restoreWindows = true
    var largeDocumentKB = 512
    var appearance = "System"
    var lightTheme = "github-light"
    var darkTheme = "github-dark"
    var render = RenderPreferences()
    var export = ExportOptions()
    var revealExport = false
    var printMargin: Double?

    static let lightThemes = [
        "github-light", "classic-serif", "academic-paper", "tech-spec", "apple-hig-light", "editorial-magazine",
        "minimal-zen", "nord-light", "solarized-light", "catppuccin-latte", "gruvbox-light", "sepia-reading",
    ]
    static let darkThemes = [
        "github-dark", "apple-hig-dark", "nord-dark", "solarized-dark", "catppuccin-mocha", "dracula", "tokyo-night",
        "one-dark", "gruvbox-dark", "rose-pine",
    ]
    var effectiveLanguage: String { ReaderLanguage.resolve(language) }
    var locale: Locale { Locale(identifier: effectiveLanguage) }
    func localized(_ key: String) -> String {
        let preferred = effectiveLanguage
        guard preferred == "zh-Hans", let path = Bundle.main.path(forResource: "zh-Hans", ofType: "lproj") else {
            return key
        }
        return Bundle(path: path)?.localizedString(forKey: key, value: key, table: nil) ?? key
    }
    func resolved(dark: Bool, zoom: Double?) -> RenderPreferences {
        var result = render
        result.theme = (appearance == "Dark" || appearance == "System" && dark) ? darkTheme : lightTheme
        result.zoom = zoom ?? render.zoom
        result.largeDocumentKB = largeDocumentKB
        result.language = effectiveLanguage
        result.printBackground = export.printBackground
        return result
    }
}

final class Preferences: ObservableObject {
    static let shared: Preferences = {
        #if DEBUG
        if let id = ProcessInfo.processInfo.environment["IVIEWER_TEST_SESSION"], UUID(uuidString: id) != nil,
           let suite = UserDefaults(suiteName: "iViewer.UITests." + id) { return Preferences(defaults: suite) }
        #endif
        return Preferences()
    }()
    let defaults: UserDefaults
    private let key = "iViewer.preferences"
    @Published var values: SettingsValues {
        didSet { if let data = try? JSONEncoder().encode(values) { defaults.set(data, forKey: key) } }
    }
    init(defaults: UserDefaults = .standard) {
        self.defaults = defaults
        values =
            defaults.data(forKey: key).flatMap { try? JSONDecoder().decode(SettingsValues.self, from: $0) }
            ?? SettingsValues()
    }
}
