import AppKit

/// Asks GitHub for the latest release. It only tells the user; it downloads and installs nothing.
final class Updater {
    struct Release: Decodable {
        let tag_name: String
        let html_url: URL

        var version: String { String(tag_name.drop(while: { $0 == "v" })) }
    }

    private static let api = URL(string: "https://api.github.com/repos/kangfarih/ChargeAlarm/releases/latest")!
    private static let pages = "https://github.com/kangfarih/ChargeAlarm/releases/"
    private static let lastCheckKey = "lastUpdateCheck"
    private static let announcedKey = "announcedUpdate"

    /// The newer release, once one has been found.
    private(set) var available: Release?
    private var lastAttempt = Date.distantPast
    /// Called once per new version found by the daily check.
    var onFound: (Release) -> Void = { _ in }

    private let current = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "0"

    /// Checks if the last successful check was a day ago or more.
    func checkIfDue() {
        let last = UserDefaults.standard.object(forKey: Self.lastCheckKey) as? Date ?? .distantPast
        // After a failed check, wait an hour before trying again.
        if Date().timeIntervalSince(last) >= 24 * 3600, Date().timeIntervalSince(lastAttempt) >= 3600 {
            check(manual: false)
        }
    }

    /// Opens the release page of the newer version.
    func openDownload() {
        if let available { NSWorkspace.shared.open(available.html_url) }
    }

    /// A manual check always answers with a dialog; the daily one stays quiet unless there is news.
    func check(manual: Bool) {
        lastAttempt = Date()
        var request = URLRequest(url: Self.api, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 15)
        request.setValue("application/vnd.github+json", forHTTPHeaderField: "Accept")
        URLSession.shared.dataTask(with: request) { [weak self] data, response, _ in
            var release: Release?
            if (response as? HTTPURLResponse)?.statusCode == 200, let data {
                release = try? JSONDecoder().decode(Release.self, from: data)
            }
            // Only Mac releases (vX.Y.Z) from this repository are offered.
            if let found = release,
               !found.tag_name.hasPrefix("v") || !found.html_url.absoluteString.hasPrefix(Self.pages) {
                release = nil
            }
            DispatchQueue.main.async { self?.finish(release, manual: manual) }
        }.resume()
    }

    private func finish(_ release: Release?, manual: Bool) {
        guard let release else {
            if manual { show("Could not check for updates", "Check your internet connection and try again later.") }
            return
        }
        UserDefaults.standard.set(Date(), forKey: Self.lastCheckKey)
        let newer = release.version.compare(current, options: .numeric) == .orderedDescending
        available = newer ? release : nil

        if manual {
            if newer {
                if show("Version \(release.version) is available", "You have \(current).",
                        buttons: ["Download", "Later"]) == .alertFirstButtonReturn {
                    openDownload()
                }
            } else {
                show("You are up to date", "ChargeAlarm \(current) is the latest version.")
            }
        } else if newer, UserDefaults.standard.string(forKey: Self.announcedKey) != release.version {
            UserDefaults.standard.set(release.version, forKey: Self.announcedKey)
            onFound(release)
        }
    }

    @discardableResult
    private func show(_ title: String, _ text: String, buttons: [String] = ["OK"]) -> NSApplication.ModalResponse {
        let alert = NSAlert()
        alert.messageText = title
        alert.informativeText = text
        buttons.forEach { alert.addButton(withTitle: $0) }
        NSApp.activate(ignoringOtherApps: true)
        return alert.runModal()
    }
}
