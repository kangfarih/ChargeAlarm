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

    // Optional so that settings saved by older versions still load.
    var effect: ScreenEffect?      // nil means the popup alert type
    var effectSeconds: Int?        // nil means 30, 0 means until stopped
    var sleepAt: Int?              // low battery only: sleep the Mac at this percent, nil means never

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

    var hasOutput: Bool { showPopup || playSound || showNotification || effect != nil }
}

/// All user settings, saved on every change.
/// Groups of alert settings that can be shared by both alerts or set separately.
enum StyleSection: String, CaseIterable {
    case type, when, text, popup, sound

    var title: String {
        switch self {
        case .type: return "Alert type"
        case .when: return "When it alerts"
        case .text: return "Text"
        case .popup: return "Popup style"
        case .sound: return "Sound"
        }
    }
}

extension AlertConfig {
    /// Copies one group of settings from another alert.
    mutating func copy(_ section: StyleSection, from o: AlertConfig) {
        switch section {
        case .type: effect = o.effect; effectSeconds = o.effectSeconds
        case .when: showPopup = o.showPopup; playSound = o.playSound
                    showNotification = o.showNotification; repeatMinutes = o.repeatMinutes
        case .text: title = o.title; message = o.message
        case .popup: style = o.style; position = o.position; accent = o.accent
        case .sound: sound = o.sound; customSoundPath = o.customSoundPath
                     volume = o.volume; ringSeconds = o.ringSeconds
        }
    }

    func same(_ section: StyleSection, as o: AlertConfig) -> Bool {
        var copy = self
        copy.copy(section, from: o)
        return copy == self
    }
}

final class Store: ObservableObject {
    private let defaults = UserDefaults.standard

    @Published var full: AlertConfig { didSet { save(full, "alert.full"); onChange() } }
    @Published var low: AlertConfig { didSet { save(low, "alert.low"); onChange() } }
    @Published var snoozeMinutes: Int { didSet { defaults.set(snoozeMinutes, forKey: "snoozeMinutes"); onChange() } }

    @Published var showDockIcon: Bool { didSet { defaults.set(showDockIcon, forKey: "showDockIcon"); onDockChange() } }
    var onDockChange: () -> Void = {}

    @Published var showPercentInIcon: Bool { didSet { defaults.set(showPercentInIcon, forKey: "showPercentInIcon"); onChange() } }

    /// Lets screen effects blur and bend the real screen. Needs Screen Recording permission.
    @Published var bendScreen: Bool {
        didSet {
            defaults.set(bendScreen, forKey: "bendScreen")
            if bendScreen, !CGPreflightScreenCaptureAccess() { CGRequestScreenCaptureAccess() }
        }
    }

    // Live state shown in the window; not saved.
    @Published var paused = false { didSet { onChange() } }
    @Published var status = ""
    /// Sections the two alerts set separately; every other section is shared.
    @Published var separate: Set<StyleSection> {
        didSet { defaults.set(separate.map(\.rawValue), forKey: "separateSections") }
    }
    @Published var tab = "alerts"         // tab shown in the settings window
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
        var low = Store.load("alert.low") ?? .defaultLow
        if let saved = defaults.stringArray(forKey: "separateSections") {
            separate = Set(saved.compactMap(StyleSection.init(rawValue:)))
        } else if defaults.data(forKey: "alert.full") != nil {
            // Upgrading: keep every section that already differs separate, so no alarm changes.
            separate = Set(StyleSection.allCases.filter { !full.same($0, as: low) }).union([.text])
        } else {
            // Fresh start: only the wording differs.
            separate = [.text]
            for section in StyleSection.allCases where section != .text { low.copy(section, from: full) }
        }
        self.low = low
        let snooze = defaults.integer(forKey: "snoozeMinutes")
        snoozeMinutes = snooze > 0 ? snooze : 15
        showPercentInIcon = UserDefaults.standard.bool(forKey: "showPercentInIcon")
        bendScreen = UserDefaults.standard.bool(forKey: "bendScreen")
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
