cask "iviewer" do
  version "0.1.0"
  sha256 :no_check # DMGs are signed per build. SHA256SUMS.txt accompanies each release.

  url "https://github.com/tairan/iviewer/releases/download/v#{version}/iViewer-#{version}-universal.dmg"
  name "iViewer"
  desc "Offline Markdown reader with Finder Quick Look previews"
  homepage "https://github.com/tairan/iviewer"

  depends_on macos: :ventura
  app "iViewer.app"

  zap trash: [
    "~/Library/Containers/com.chieworks.iviewer",
    "~/Library/Containers/com.chieworks.iviewer.QuickLook",
    "~/Library/Preferences/com.chieworks.iviewer.plist",
    "~/Library/Saved Application State/com.chieworks.iviewer.savedState",
  ]
end
