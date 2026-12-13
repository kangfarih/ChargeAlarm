import AppKit
import CryptoKit

/// Asks GitHub for the latest release, downloads a newer one and installs it. Only a DMG signed with the
/// key behind `publicKey` is accepted (see sign.swift); anything else is left to the release page.
final class Updater {
    struct Release: Decodable {
        let tag_name: String
        let html_url: URL
        let assets: [Asset]

        var version: String { String(tag_name.drop(while: { $0 == "v" })) }
    }

    struct Asset: Decodable {
        let name: String
        let browser_download_url: URL
    }

    private static let api = URL(string: "https://api.github.com/repos/kangfarih/ChargeAlarm/releases/latest")!
    private static let pages = "https://github.com/kangfarih/ChargeAlarm/releases/"
    private static let lastCheckKey = "lastUpdateCheck"
    private static let installingKey = "installingUpdate"
    private static let failedKey = "failedUpdate"
    private static let announcedKey = "announcedUpdate"
    private static let publicKey = "1DgC+jt+NGx5FuPUMYjFXtLCnh5RzYXdgIqKcolRJd4="

    /// The newer release, once one has been found.
    private(set) var available: Release?
    private var lastAttempt = Date.distantPast
    /// The installer of that version, once downloaded and its signature checked.
    private(set) var installer: URL?
    private var downloading = false
    private(set) var installing = false
    private var asking = false               // a dialog with "Later" is open
    private var postponedUntil = Date.distantPast
    /// Called just before the app quits to relaunch.
    var onWillRelaunch: () -> Void = {}
    /// Called once per new version found by the daily check, after the download.
    var onFound: (Release, _ downloaded: Bool) -> Void = { _, _ in }

    private let current = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "0"

    var automatic: Bool {
        get { UserDefaults.standard.object(forKey: "updateAutomatically") as? Bool ?? true }
        set { UserDefaults.standard.set(newValue, forKey: "updateAutomatically") }
    }

    /// False when run from the DMG or a folder that cannot be written to.
    private var canReplaceSelf: Bool {
        let path = Bundle.main.bundleURL.path
        return !path.contains("/AppTranslocation/") &&
            FileManager.default.isWritableFile(atPath: Bundle.main.bundleURL.deletingLastPathComponent().path)
    }

    /// True when the daily check may install by itself. A version that failed once is not retried.
    var readyToInstall: Bool {
        automatic && !installing && !asking && Date() >= postponedUntil && installer != nil && canReplaceSelf &&
            UserDefaults.standard.string(forKey: Self.failedKey) != available?.version
    }

    /// The version just installed, answered once after the relaunch.
    func takeInstalledVersion() -> String? {
        let version = UserDefaults.standard.string(forKey: Self.installingKey)
        UserDefaults.standard.removeObject(forKey: Self.installingKey)
        return version == current ? version : nil
    }

    /// Checks if the last successful check was a day ago or more.
    func checkIfDue() {
        let last = UserDefaults.standard.object(forKey: Self.lastCheckKey) as? Date ?? .distantPast
        // After a failed check, wait an hour before trying again.
        if Date().timeIntervalSince(last) >= 24 * 3600, Date().timeIntervalSince(lastAttempt) >= 3600 {
            check(manual: false)
        }
    }

    /// Installs the downloaded version, or downloads it first.
    func openDownload() {
        if installer != nil, canReplaceSelf {
            install()
        } else if let installer {
            NSWorkspace.shared.open(installer)
        } else if let available {
            fetch(available)
        }
    }

    /// Replaces this app with the downloaded one, then relaunches.
    func install() {
        guard !installing, let installer, let version = available?.version else { return }
        installing = true
        let app = Bundle.main.bundleURL
        DispatchQueue.global().async {
            let done = Self.replace(app, from: installer, version: version)
            DispatchQueue.main.async { [self] in
                if done {
                    UserDefaults.standard.set(version, forKey: Self.installingKey)
                    onWillRelaunch()
                    Self.relaunch(app)
                } else {
                    installing = false
                    UserDefaults.standard.set(version, forKey: Self.failedKey)
                    show("Could not install version \(version)",
                         "Download it from the release page and replace the app yourself.")
                    if let page = available?.html_url { NSWorkspace.shared.open(page) }
                }
            }
        }
    }

    /// Swaps `app` for the one inside `dmg`. The old app stays in place unless every step works.
    static func replace(_ app: URL, from dmg: URL, version: String) -> Bool {
        let files = FileManager.default
        guard let work = try? files.url(for: .itemReplacementDirectory, in: .userDomainMask,
                                        appropriateFor: app, create: true) else { return false }
        defer { try? files.removeItem(at: work) }
        let mount = work.appendingPathComponent("dmg")
        guard run("/usr/bin/hdiutil", "attach", dmg.path, "-nobrowse", "-readonly", "-mountpoint", mount.path)
        else { return false }
        defer { _ = run("/usr/bin/hdiutil", "detach", mount.path, "-force") }

        let fresh = work.appendingPathComponent(app.lastPathComponent)
        guard (try? files.copyItem(at: mount.appendingPathComponent("ChargeAlarm.app"), to: fresh)) != nil,
              run("/usr/bin/codesign", "--verify", "--deep", "--strict", fresh.path),
              let info = NSDictionary(contentsOf: fresh.appendingPathComponent("Contents/Info.plist")),
              info["CFBundleIdentifier"] as? String == "local.chargealarm",
              // The signature covers the file, not the tag, so an old signed DMG must not pass as new.
              info["CFBundleShortVersionString"] as? String == version
        else { return false }
        return (try? files.replaceItemAt(app, withItemAt: fresh)) != nil
    }

    private static func run(_ tool: String, _ arguments: String...) -> Bool {
        let process = Process()
        process.executableURL = URL(fileURLWithPath: tool)
        process.arguments = arguments
        process.standardOutput = FileHandle.nullDevice
        process.standardError = FileHandle.nullDevice
        guard (try? process.run()) != nil else { return false }
        process.waitUntilExit()
        return process.terminationStatus == 0
    }

    /// Opens the app again once this process has gone, without showing the settings window.
    private static func relaunch(_ app: URL) {
        let process = Process()
        process.executableURL = URL(fileURLWithPath: "/bin/sh")
        process.arguments = ["-c", "while kill -0 \"$1\" 2>/dev/null; do sleep 0.2; done; /usr/bin/open \"$2\" --args --updated",
                             "sh", String(ProcessInfo.processInfo.processIdentifier), app.path]
        guard (try? process.run()) != nil else { return }
        NSApp.terminate(nil)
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
        if available?.version != release.version { installer = nil }
        available = newer ? release : nil

        guard newer else {
            if manual { show("You are up to date", "ChargeAlarm \(current) is the latest version.") }
            return
        }
        if manual {
            if installer != nil {
                offerInstall(release)
            } else if ask("Version \(release.version) is available", "You have \(current).", "Download") {
                fetch(release)
            }
        } else if automatic {
            download(release) { [weak self] file in
                self?.installer = file
                self?.announce(release, downloaded: file != nil)
            }
        } else {
            announce(release, downloaded: false)     // nothing is downloaded until the user asks
        }
    }

    private func announce(_ release: Release, downloaded: Bool) {
        guard UserDefaults.standard.string(forKey: Self.announcedKey) != release.version else { return }
        UserDefaults.standard.set(release.version, forKey: Self.announcedKey)
        onFound(release, downloaded)
    }

    /// Downloads because the user asked, then offers to install.
    private func fetch(_ release: Release) {
        if downloading {
            show("Still downloading", "Version \(release.version) is on its way. Try again in a moment.")
            return
        }
        download(release) { [weak self] file in
            guard let self else { return }
            installer = file
            if file != nil {
                offerInstall(release)
            } else if ask("Could not download version \(release.version)", "Get it from the release page instead.",
                          "Download Page") {
                NSWorkspace.shared.open(release.html_url)
            }
        }
    }

    private func offerInstall(_ release: Release) {
        if ask("Version \(release.version) is ready to install", "Installing restarts ChargeAlarm.", "Install") {
            openDownload()
        }
    }

    /// A question with "Later" as the other answer, which holds off the automatic install for a day.
    private func ask(_ title: String, _ text: String, _ yes: String) -> Bool {
        asking = true
        defer { asking = false }
        if show(title, text, buttons: [yes, "Later"]) == .alertFirstButtonReturn { return true }
        postponedUntil = Date().addingTimeInterval(24 * 3600)
        return false
    }

    /// Saves the DMG to Downloads. Answers nil unless its signature is good.
    private func download(_ release: Release, done: @escaping (URL?) -> Void) {
        func asset(_ name: String) -> URL? {
            release.assets.first { $0.name == name }?.browser_download_url
        }
        guard !downloading,
              release.version.allSatisfy({ $0.isNumber || $0 == "." }),
              let dmg = asset("ChargeAlarm.dmg"), let sig = asset("ChargeAlarm.dmg.sig"),
              [dmg, sig].allSatisfy({ $0.absoluteString.hasPrefix(Self.pages + "download/") }),
              let folder = FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask).first
        else { return done(nil) }
        let target = folder.appendingPathComponent("ChargeAlarm-\(release.version).dmg")
        downloading = true

        let finish = { (saved: URL?) in
            DispatchQueue.main.async { [weak self] in
                self?.downloading = false
                done(saved)
            }
        }
        URLSession.shared.dataTask(with: sig) { data, _, _ in
            guard let data, let signature = Data(base64Encoded: data) else { return finish(nil) }
            if Self.signed(target, signature) { return finish(target) }
            URLSession.shared.downloadTask(with: dmg) { temp, _, _ in
                // The temporary file is gone when this closure returns, so move it now.
                guard let temp, Self.signed(temp, signature) else { return finish(nil) }
                try? FileManager.default.removeItem(at: target)
                finish((try? FileManager.default.moveItem(at: temp, to: target)) == nil ? nil : target)
            }.resume()
        }.resume()
    }

    static func signed(_ file: URL, _ signature: Data) -> Bool {
        guard let data = try? Data(contentsOf: file), let raw = Data(base64Encoded: publicKey),
              let key = try? Curve25519.Signing.PublicKey(rawRepresentation: raw) else { return false }
        return key.isValidSignature(signature, for: data)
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
