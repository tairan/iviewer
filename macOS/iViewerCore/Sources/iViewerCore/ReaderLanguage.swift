import Foundation

public enum ReaderLanguage {
    public static func resolve(_ selection: String = "System", preferred: [String] = Locale.preferredLanguages) -> String {
        if ["en", "zh-Hans"].contains(selection) { return selection }
        return Bundle.preferredLocalizations(from: ["en", "zh-Hans"], forPreferences: preferred).first ?? "en"
    }
}
