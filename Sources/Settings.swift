import AppKit
import SwiftUI

enum AlertKind: String, CaseIterable {
    case full, low

    var name: String { self == .full ? "Charged alert" : "Low battery alert" }
    var levels: ClosedRange<Int> { self == .full ? 50...100 : 5...50 }
    var stopTitle: String { self == .full ? "Stop until unplugged" : "Stop until plugged in" }

    /// True when the battery is in the state this alert warns about.
    func matches(_ battery: Battery, level: Int) -> Bool {
        self == .full ? battery.pluggedIn && battery.percent >= level
                      : !battery.pluggedIn && battery.percent <= level
    }

    /// True when the charger changed in a way that ends "snooze" and "stop".
    func isReset(by battery: Battery) -> Bool {
        self == .full ? !battery.pluggedIn : battery.pluggedIn
    }
}

enum PopupStyle: String, Codable, CaseIterable, Identifiable {
    case standard = "Standard", large = "Large", fullScreen = "Full screen"
    var id: String { rawValue }
}

enum PopupPosition: String, Codable, CaseIterable, Identifiable {
    case center = "Center", topRight = "Top right"
    var id: String { rawValue }
}

enum Accent: String, Codable, CaseIterable, Identifiable {
    case green = "Green", blue = "Blue", orange = "Orange", red = "Red", purple = "Purple", graphite = "Graphite"
    var id: String { rawValue }
    var color: Color {
        switch self {
        case .green: return .green
        case .blue: return .blue
        case .orange: return .orange
        case .red: return .red
        case .purple: return .purple
        case .graphite: return .gray
        }
    }
}

struct AlertConfig: Codable, Equatable {
    var enabled = true
    var level: Int
    var showPopup = true
    var playSound = true
    var showNotification = true

    var title: String
    var message: String

    var style = PopupStyle.standard
    var position = PopupPosition.center
    var accent: Accent

    var sound: String
    var customSoundPath = ""
    var volume = 1.0
    var ringSeconds = 60
    var repeatMinutes = 5          // 0 means ring once only

    static let customSound = "Custom file"

    static let defaultFull = AlertConfig(
        level: 80, title: "Unplug your charger",
        message: "Battery is at {percent}% (alert set at {level}%).",
        accent: .green, sound: "Glass")

    static let defaultLow = AlertConfig(
        level: 20, title: "Plug in your charger",
        message: "Battery is low: {percent}% (alert set at {level}%).",
        accent: .red, sound: "Sosumi")

    func filled(_ text: String, percent: Int) -> String {
        text.replacingOccurrences(of: "{percent}", with: String(percent))
            .replacingOccurrences(of: "{level}", with: String(level))
    }

    var hasOutput: Bool { showPopup || playSound || showNotification }
}

/// All user settings, saved on every change.
final class Store: ObservableObject {
    private let defaults = UserDefaults.standard

    @Published var full: AlertConfig { didSet { save(full, "alert.full"); onChange() } }
    @Published var low: AlertConfig { didSet { save(low, "alert.low"); onChange() } }
    @Published var snoozeMinutes: Int { didSet { defaults.set(snoozeMinutes, forKey: "snoozeMinutes"); onChange() } }

    @Published var showDockIcon: Bool { didSet { defaults.set(showDockIcon, forKey: "showDockIcon"); onDockChange() } }
    var onDockChange: () -> Void = {}

    @Published var showPercentInIcon: Bool { didSet { defaults.set(showPercentInIcon, forKey: "showPercentInIcon"); onChange() } }

    // Live state shown in the window; not saved.
    @Published var paused = false { didSet { onChange() } }
    @Published var status = ""
    @Published var tab = "charged"        // tab shown in the settings window
    @Published var alarmActive = false
    @Published var login = NSControl.StateValue.off

    var onChange: () -> Void = {}

    init() {
        var full = Store.load("alert.full") ?? .defaultFull
        // Keep the level chosen in version 1.0.
        if defaults.data(forKey: "alert.full") == nil, defaults.integer(forKey: "threshold") > 0 {
            full.level = defaults.integer(forKey: "threshold")
        }
        self.full = full
        low = Store.load("alert.low") ?? .defaultLow
        let snooze = defaults.integer(forKey: "snoozeMinutes")
        snoozeMinutes = snooze > 0 ? snooze : 15
        showPercentInIcon = UserDefaults.standard.bool(forKey: "showPercentInIcon")
        showDockIcon = UserDefaults.standard.object(forKey: "showDockIcon") as? Bool ?? true
    }

    subscript(kind: AlertKind) -> AlertConfig {
        get { kind == .full ? full : low }
        set { if kind == .full { full = newValue } else { low = newValue } }
    }

    private static func load(_ key: String) -> AlertConfig? {
        guard let data = UserDefaults.standard.data(forKey: key) else { return nil }
        return try? JSONDecoder().decode(AlertConfig.self, from: data)
    }

    private func save(_ config: AlertConfig, _ key: String) {
        defaults.set(try? JSONEncoder().encode(config), forKey: key)
    }
}
