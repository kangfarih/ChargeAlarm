import AppKit
import IOKit.ps
import ServiceManagement
import SwiftUI
import UserNotifications

final class AppDelegate: NSObject, NSApplicationDelegate, NSMenuDelegate,
                         UNUserNotificationCenterDelegate {
    private struct ActiveAlarm {
        let kind: AlertKind
        let isTest: Bool
    }

    private let store = Store()
    private let history = History()
    private let statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
    private let ringer = Ringer()
    private var popup: NSPanel?
    private let effects = EffectOverlay()
    private let sleeper = Sleeper()
    private let updater = Updater()
    private var updateItem: NSMenuItem!
    private var autoUpdateItem: NSMenuItem!
    private var active: ActiveAlarm?
    private var snoozedUntil: [AlertKind: Date] = [:]
    private var stopped: Set<AlertKind> = []
    private var testTimer: Timer?
    private static let carriedKey = "carriedOverUpdate"
    private var window: NSWindow?

    private let statusLine = NSMenuItem(title: "", action: nil, keyEquivalent: "")
    private let healthLine = NSMenuItem(title: "", action: nil, keyEquivalent: "")
    private let healthDetail = NSMenuItem(title: "", action: nil, keyEquivalent: "")
    private var snoozeItem: NSMenuItem!
    private var stopItem: NSMenuItem!
    private var fullItem: NSMenuItem!
    private var lowItem: NSMenuItem!
    private var pauseItem: NSMenuItem!
    private var percentItem: NSMenuItem!
    private var loginItem: NSMenuItem!

    func applicationDidFinishLaunching(_ notification: Notification) {
        buildMainMenu()
        buildStatusMenu()

        let center = UNUserNotificationCenter.current()
        center.delegate = self
        center.requestAuthorization(options: [.alert]) { _, _ in }

        // Apply changes after the new value is stored.
        store.onChange = { [weak self] in DispatchQueue.main.async { self?.check() } }

        applyDockIcon()
        store.onDockChange = { [weak self] in
            DispatchQueue.main.async {
                self?.applyDockIcon()
                self?.showWindow()      // switching the Dock icon can hide the window
            }
        }

        // Instant updates when macOS reports a power change.
        let context = Unmanaged.passUnretained(self).toOpaque()
        if let source = IOPSNotificationCreateRunLoopSource({ context in
            guard let context else { return }
            Unmanaged<AppDelegate>.fromOpaque(context).takeUnretainedValue().check()
        }, context)?.takeRetainedValue() {
            CFRunLoopAddSource(CFRunLoopGetMain(), source, .commonModes)
        }

        updater.onFound = { [weak self] release, downloaded in
            self?.notify("ChargeAlarm \(release.version) is available",
                         downloaded ? "Downloaded. It installs when the app is idle, or from the menu bar icon."
                                    : "Open the menu bar icon to download it.")
        }

        updater.onWillRelaunch = { [weak self] in self?.saveForRelaunch() }

        // Backup check, also needed to end a snooze. The update check runs at most once a day.
        let timer = Timer(timeInterval: 30, repeats: true) { [weak self] _ in
            self?.check()
            self?.updater.checkIfDue()
            self?.installUpdateIfIdle()
        }
        RunLoop.main.add(timer, forMode: .common)

        refreshLogin()
        restoreAfterRelaunch()
        check()
        updater.checkIfDue()
        if let version = updater.takeInstalledVersion() {
            notify("ChargeAlarm was updated", "You now have version \(version).")
        }

        // Stay quiet when macOS starts the app at login.
        let event = NSAppleEventManager.shared().currentAppleEvent
        let atLogin = event?.paramDescriptor(forKeyword: keyAEPropData)?.enumCodeValue
            == keyAELaunchedAsLogInItem
        if !atLogin && !CommandLine.arguments.contains("--updated") { showWindow() }
    }

    // Opening the app again while it is running brings the window back.
    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows: Bool) -> Bool {
        showWindow()
        return false
    }

    private func applyDockIcon() {
        NSApp.setActivationPolicy(store.showDockIcon ? .regular : .accessory)
    }

    // MARK: Alarm logic

    private func check() {
        let battery = Battery.read()
        if battery != nil { history.recordIfNeeded() }
        // Published values are written only when they change, to avoid needless redraws.
        let status = battery?.summary ?? "No battery found"
        if store.status != status { store.status = status }
        updateStatusItem(battery)
        guard let battery else { return }
        checkSleep(battery)

        for kind in AlertKind.allCases where kind.isReset(by: battery) {
            snoozedUntil[kind] = nil
            stopped.remove(kind)
        }

        if let active, !active.isTest {
            let config = store[active.kind]
            if store.paused || !config.enabled || !active.kind.matches(battery, level: config.level) {
                dismiss()
            }
        }

        if active != nil || store.paused { return }
        for kind in AlertKind.allCases {
            let config = store[kind]
            guard config.enabled, config.hasOutput, !stopped.contains(kind),
                  kind.matches(battery, level: config.level) else { continue }
            if let until = snoozedUntil[kind], until > Date() { continue }
            fire(kind, percent: battery.percent, isTest: false)
            return
        }
    }

    private func checkSleep(_ battery: Battery) {
        let config = store[.low]
        guard let at = config.sleepAt, config.enabled, !store.paused,
              !battery.pluggedIn, battery.percent <= min(at, config.level) else {
            sleeper.reset()     // charger back, or the rule is off, or the battery recovered
            return
        }
        if !sleeper.done { sleeper.start(percent: battery.percent) }
    }

    private func fire(_ kind: AlertKind, percent: Int, isTest: Bool) {
        dismiss()
        let config = store[kind]
        let title = config.filled(config.title, percent: percent)
        let message = config.filled(config.message, percent: percent)
        active = ActiveAlarm(kind: kind, isTest: isTest)
        store.alarmActive = true

        let showEffect = { [weak self] in
            guard let effect = config.effect else { return }
            // With a popup the effect stays until the alarm ends; the timer is for alerts without one.
            self?.effects.start(effect, kind: kind, percent: percent,
                                seconds: config.showPopup ? 0 : config.effectSeconds ?? 30,
                                bendScreen: self?.store.bendScreen ?? false)
        }
        showEffect()
        if config.showPopup {
            var card = config
            if card.effect != nil { card.style = .standard }   // a big popup would hide the effect
            popup = Popup.make(PopupView(
                kind: kind, config: card, title: title, message: message,
                snoozeMinutes: store.snoozeMinutes, isTest: isTest,
                onSnooze: { [weak self] in self?.snoozeActive() },
                onStop: { [weak self] in self?.stopActive() }))
        }
        if config.showNotification { notify(title, message) }
        ringer.start(config) { [weak self] in
            showEffect()
            if config.showNotification { self?.notify(title, message) }
        }
        if isTest { endTestLater(config) }
    }

    /// A test with no popup has nothing to close, so it ends with its sound and effect.
    /// Left active it would hold back real alerts.
    private func endTestLater(_ config: AlertConfig) {
        let effect = config.effect == nil ? nil : config.effectSeconds ?? 30
        guard !config.showPopup, effect != 0 else { return }     // 0 means "until stopped"
        let seconds = max(config.playSound ? config.ringSeconds : 0, effect ?? 0, 10)
        let timer = Timer(timeInterval: Double(seconds), repeats: false) { [weak self] _ in self?.dismiss() }
        RunLoop.main.add(timer, forMode: .common)
        testTimer = timer
    }

    /// Snooze, stop and pause live in memory, so an update's relaunch must carry them over.
    private func saveForRelaunch() {
        UserDefaults.standard.set([
            "paused": store.paused,
            "stopped": stopped.map(\.rawValue),
            "snoozed": Dictionary(uniqueKeysWithValues: snoozedUntil.map { ($0.key.rawValue, $0.value) }),
        ] as [String: Any], forKey: Self.carriedKey)
    }

    private func restoreAfterRelaunch() {
        guard let saved = UserDefaults.standard.dictionary(forKey: Self.carriedKey) else { return }
        UserDefaults.standard.removeObject(forKey: Self.carriedKey)
        store.paused = saved["paused"] as? Bool ?? false
        stopped = Set((saved["stopped"] as? [String] ?? []).compactMap(AlertKind.init))
        for (name, until) in saved["snoozed"] as? [String: Date] ?? [:] {
            if let kind = AlertKind(rawValue: name) { snoozedUntil[kind] = until }
        }
    }

    private func dismiss() {
        testTimer?.invalidate()
        testTimer = nil
        ringer.stop()
        effects.stop()
        popup?.close()
        popup = nil
        active = nil
        if store.alarmActive { store.alarmActive = false }
    }

    @objc private func snoozeActive() {
        guard let active else { return }
        if !active.isTest {
            snoozedUntil[active.kind] = Date().addingTimeInterval(Double(store.snoozeMinutes * 60))
        }
        dismiss()
    }

    @objc private func stopActive() {
        guard let active else { return }
        if !active.isTest { stopped.insert(active.kind) }
        dismiss()
    }

    private func test(_ kind: AlertKind) {
        fire(kind, percent: store[kind].level, isTest: true)   // preview at the alert level
    }

    private func preview(_ effect: ScreenEffect, _ kind: AlertKind) {
        guard active == nil else { return }     // never replace a real alarm
        effects.start(effect, kind: kind, percent: store[kind].level, seconds: 8, bendScreen: store.bendScreen)
    }

    private func notify(_ title: String, _ message: String) {
        let content = UNMutableNotificationContent()
        content.title = title
        content.body = message
        UNUserNotificationCenter.current().add(
            UNNotificationRequest(identifier: "charge-alarm", content: content, trigger: nil))
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter,
                                willPresent notification: UNNotification,
                                withCompletionHandler done: @escaping (UNNotificationPresentationOptions) -> Void) {
        done([.banner])
    }

    // MARK: Menu bar

    private func updateStatusItem(_ battery: Battery?) {
        let symbol = battery?.pluggedIn == true ? "bolt.fill" : "battery.100"
        let image = NSImage(systemSymbolName: symbol, accessibilityDescription: "ChargeAlarm")
        image?.isTemplate = true
        if store.showPercentInIcon, let battery {
            statusItem.button?.image = StatusIcon.percentage(battery.percent, pluggedIn: battery.pluggedIn)
        } else {
            statusItem.button?.image = image
        }
        statusItem.button?.toolTip = store.status
        statusLine.title = store.status + (store.paused ? " (paused)" : "")
    }

    private func buildStatusMenu() {
        let menu = NSMenu()
        menu.delegate = self
        menu.autoenablesItems = false
        menu.addItem(statusLine)
        statusLine.isEnabled = false
        menu.addItem(healthLine)
        healthLine.isEnabled = false
        menu.addItem(healthDetail)
        healthDetail.isEnabled = false
        menu.addItem(.separator())
        snoozeItem = item("Snooze alarm", #selector(snoozeActive))     // only shown during an alarm
        stopItem = item("Stop alarm", #selector(stopActive))
        menu.addItem(snoozeItem)
        menu.addItem(stopItem)
        // Alerts
        fullItem = item(AlertKind.full.name, #selector(toggleFull))
        lowItem = item(AlertKind.low.name, #selector(toggleLow))
        pauseItem = item("Pause all alerts", #selector(togglePause))
        menu.addItem(fullItem)
        menu.addItem(lowItem)
        menu.addItem(pauseItem)
        menu.addItem(.separator())
        // Windows
        menu.addItem(item("Battery history…", #selector(openHistory)))
        menu.addItem(item("Settings…", #selector(openSettings), key: ","))
        menu.addItem(.separator())
        // Options
        percentItem = item("Show percentage in icon", #selector(togglePercent))
        loginItem = item("Start at Login", #selector(toggleLogin))
        autoUpdateItem = item("Update automatically", #selector(toggleAutoUpdate))
        menu.addItem(percentItem)
        menu.addItem(loginItem)
        menu.addItem(autoUpdateItem)
        menu.addItem(.separator())
        // About the app
        let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "?"
        let versionItem = NSMenuItem(title: "Version \(version)", action: nil, keyEquivalent: "")
        versionItem.isEnabled = false
        menu.addItem(versionItem)
        updateItem = item("Check for updates…", #selector(checkForUpdates))
        menu.addItem(updateItem)
        menu.addItem(.separator())
        menu.addItem(item("Quit ChargeAlarm", #selector(quit), key: "q"))
        statusItem.menu = menu
    }

    /// Needed so copy, paste and close shortcuts work in the settings window.
    private func buildMainMenu() {
        let edit = NSMenu(title: "Edit")
        edit.addItem(NSMenuItem(title: "Cut", action: #selector(NSText.cut(_:)), keyEquivalent: "x"))
        edit.addItem(NSMenuItem(title: "Copy", action: #selector(NSText.copy(_:)), keyEquivalent: "c"))
        edit.addItem(NSMenuItem(title: "Paste", action: #selector(NSText.paste(_:)), keyEquivalent: "v"))
        edit.addItem(NSMenuItem(title: "Select All", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a"))
        edit.addItem(NSMenuItem(title: "Close Window", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w"))
        let appMenu = NSMenu()
        appMenu.addItem(item("Settings…", #selector(openSettings), key: ","))
        appMenu.addItem(item("Quit ChargeAlarm", #selector(quit), key: "q"))
        let appItem = NSMenuItem()
        appItem.submenu = appMenu
        let main = NSMenu()
        main.addItem(appItem)
        let editItem = NSMenuItem()
        editItem.submenu = edit
        main.addItem(editItem)
        NSApp.mainMenu = main
    }

    private func item(_ title: String, _ action: Selector, key: String = "") -> NSMenuItem {
        let item = NSMenuItem(title: title, action: action, keyEquivalent: key)
        item.target = self
        return item
    }

    /// Never restarts the app during an alarm, a sleep countdown, or while its window is open.
    private func installUpdateIfIdle() {
        if updater.readyToInstall, active == nil, !sleeper.counting, window?.isVisible != true {
            updater.install()
        }
    }

    @objc private func toggleAutoUpdate() {
        updater.automatic.toggle()
    }

    @objc private func checkForUpdates() {
        if updater.available != nil {
            updater.openDownload()
        } else {
            updater.check(manual: true)
        }
    }

    func menuNeedsUpdate(_ menu: NSMenu) {
        history.recordIfNeeded()
        healthLine.title = history.summary
        healthDetail.title = history.summaryDetail ?? ""
        healthDetail.isHidden = history.summaryDetail == nil
        refreshLogin()
        check()
        snoozeItem.isHidden = active == nil
        updateItem.title = updater.available.map {
            updater.installer == nil ? "Download version \($0.version)…" : "Install version \($0.version)…"
        } ?? "Check for updates…"
        autoUpdateItem.state = updater.automatic ? .on : .off
        stopItem.isHidden = active == nil
        fullItem.title = "\(AlertKind.full.name) (\(store.full.level)%)"
        lowItem.title = "\(AlertKind.low.name) (\(store.low.level)%)"
        fullItem.state = store.full.enabled ? .on : .off
        lowItem.state = store.low.enabled ? .on : .off
        pauseItem.state = store.paused ? .on : .off
        percentItem.state = store.showPercentInIcon ? .on : .off
        loginItem.state = store.login
    }

    @objc private func toggleFull() { store.full.enabled.toggle() }
    @objc private func toggleLow() { store.low.enabled.toggle() }
    @objc private func togglePause() { store.paused.toggle() }
    @objc private func togglePercent() { store.showPercentInIcon.toggle() }
    @objc private func openSettings() { showWindow() }
    @objc private func openHistory() {
        store.tab = "history"
        showWindow()
    }
    @objc private func quit() { NSApp.terminate(nil) }

    // MARK: Settings window

    private func showWindow() {
        if window == nil {
            let actions = SettingsActions(
                test: { [weak self] in self?.test($0) },
                preview: { [weak self] in self?.preview($0, $1) },
                snooze: { [weak self] in self?.snoozeActive() },
                stop: { [weak self] in self?.stopActive() },
                toggleLogin: { [weak self] in self?.toggleLogin() },
                quit: { NSApp.terminate(nil) })
            let host = NSHostingController(rootView: SettingsView(store: store, history: history, actions: actions))
            let window = NSWindow(contentViewController: host)
            window.styleMask = [.titled, .closable, .miniaturizable]
            window.title = "ChargeAlarm"
            window.isReleasedWhenClosed = false
            window.center()
            self.window = window
        }
        refreshLogin()
        NSApp.activate(ignoringOtherApps: true)
        window?.makeKeyAndOrderFront(nil)
    }

    // MARK: Start at Login

    private func refreshLogin() {
        let state: NSControl.StateValue
        switch SMAppService.mainApp.status {
        case .enabled: state = .on
        case .requiresApproval: state = .mixed
        default: state = .off
        }
        if store.login != state { store.login = state }
    }

    @objc private func toggleLogin() {
        do {
            switch SMAppService.mainApp.status {
            case .enabled:
                try SMAppService.mainApp.unregister()
            case .requiresApproval:
                SMAppService.openSystemSettingsLoginItems()
            default:
                try SMAppService.mainApp.register()
            }
        } catch {
            NSApp.activate(ignoringOtherApps: true)
            let alert = NSAlert()
            alert.messageText = "Could not change Start at Login"
            alert.informativeText = "Move ChargeAlarm to Applications and try again.\n\n\(error.localizedDescription)"
            alert.runModal()
        }
        refreshLogin()
    }
}
