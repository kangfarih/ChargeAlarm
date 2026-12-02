import SwiftUI
import UniformTypeIdentifiers

struct SettingsActions {
    var test: (AlertKind) -> Void
    var snooze: () -> Void
    var stop: () -> Void
    var toggleLogin: () -> Void
    var quit: () -> Void
}

struct SettingsView: View {
    @ObservedObject var store: Store
    let history: History
    let actions: SettingsActions

    var body: some View {
        VStack(spacing: 0) {
            Text(store.status)
                .font(.headline)
                .padding(.top, 12)

            if store.alarmActive {
                HStack {
                    Text("Alarm active")
                    Button("Snooze", action: actions.snooze)
                    Button("Stop", action: actions.stop)
                }
                .padding(.top, 8)
            }

            TabView(selection: $store.tab) {
                AlertSettingsView(kind: .full, config: $store.full, test: actions.test)
                    .tabItem { Text(AlertKind.full.name) }.tag("charged")
                AlertSettingsView(kind: .low, config: $store.low, test: actions.test)
                    .tabItem { Text(AlertKind.low.name) }.tag("low")
                HistoryView(history: history)
                    .tabItem { Text("History") }.tag("history")
                general.tabItem { Text("General") }.tag("general")
            }
            .padding(12)
        }
        .frame(width: 500, height: 640)
    }

    private var general: some View {
        Form {
            Toggle("Pause all alerts", isOn: $store.paused)
            Toggle(store.login == .mixed ? "Start at Login (approve in System Settings)" : "Start at Login",
                   isOn: Binding(get: { store.login != .off }, set: { _ in actions.toggleLogin() }))
            Toggle("Show icon in Dock", isOn: $store.showDockIcon)
            Toggle("Show percentage in menu bar icon", isOn: $store.showPercentInIcon)
            Picker("Snooze for", selection: $store.snoozeMinutes) {
                ForEach([5, 10, 15, 30, 60], id: \.self) { Text("\($0) minutes").tag($0) }
            }
            Section {
                Button("Quit ChargeAlarm", action: actions.quit)
                Text("Closing this window keeps ChargeAlarm running. Open the app again to show it.")
                    .font(.caption)
                    .foregroundColor(.secondary)
            }
        }
        .formStyle(.grouped)
    }
}

struct AlertSettingsView: View {
    let kind: AlertKind
    @Binding var config: AlertConfig
    let test: (AlertKind) -> Void

    private static let systemSounds: [String] = {
        let files = (try? FileManager.default.contentsOfDirectory(atPath: "/System/Library/Sounds")) ?? []
        return files.map { ($0 as NSString).deletingPathExtension }.sorted()
    }()

    var body: some View {
        VStack(spacing: 8) {
            Form {
                Section {
                    Toggle("Enable this alert", isOn: $config.enabled)
                    Stepper(value: $config.level, in: kind.levels, step: 5) {
                        Text(kind == .full ? "Alert when charged to \(config.level)%"
                                           : "Alert when battery drops to \(config.level)%")
                    }
                }

                Section("When it alerts") {
                    Toggle("Show popup window", isOn: $config.showPopup)
                    Toggle("Play alarm sound", isOn: $config.playSound)
                    Toggle("Show notification", isOn: $config.showNotification)
                    if !config.hasOutput {
                        Text("Nothing is selected, so this alert will do nothing.")
                            .foregroundColor(.red)
                    }
                    Picker("Repeat", selection: $config.repeatMinutes) {
                        Text("Do not repeat").tag(0)
                        ForEach([1, 2, 5, 10, 15], id: \.self) { Text("Every \($0) min").tag($0) }
                    }
                }

                Section("Text") {
                    TextField("Title", text: $config.title)
                    TextField("Message", text: $config.message)
                    Text("{percent} = battery now, {level} = alert level")
                        .font(.caption)
                        .foregroundColor(.secondary)
                }

                Section("Popup style") {
                    Picker("Size", selection: $config.style) {
                        ForEach(PopupStyle.allCases) { Text($0.rawValue).tag($0) }
                    }
                    Picker("Position", selection: $config.position) {
                        ForEach(PopupPosition.allCases) { Text($0.rawValue).tag($0) }
                    }
                    .disabled(config.style == .fullScreen)
                    Picker("Color", selection: $config.accent) {
                        ForEach(Accent.allCases) { Text($0.rawValue).tag($0) }
                    }
                }
                .disabled(!config.showPopup)

                Section("Sound") {
                    Picker("Sound", selection: $config.sound) {
                        ForEach(Self.systemSounds + [AlertConfig.customSound], id: \.self) { Text($0).tag($0) }
                    }
                    if config.sound == AlertConfig.customSound {
                        HStack {
                            Text(config.customSoundPath.isEmpty ? "No file chosen (Glass is used)"
                                 : (config.customSoundPath as NSString).lastPathComponent)
                                .lineLimit(1)
                            Spacer()
                            Button("Choose file…", action: chooseSound)
                        }
                    }
                    Slider(value: $config.volume, in: 0.1...1) { Text("Volume") }
                    Picker("Ring for", selection: $config.ringSeconds) {
                        Text("One time").tag(1)
                        ForEach([10, 30, 60], id: \.self) { Text("\($0) seconds").tag($0) }
                    }
                }
                .disabled(!config.playSound)
            }
            .formStyle(.grouped)

            HStack {
                Button("Reset to defaults") {
                    config = kind == .full ? .defaultFull : .defaultLow
                }
                Spacer()
                Button("Test this alarm") { test(kind) }
                    .disabled(!config.hasOutput)
            }
            .padding([.horizontal, .bottom], 8)
        }
    }

    private func chooseSound() {
        let panel = NSOpenPanel()
        panel.allowedContentTypes = [.audio]
        panel.allowsMultipleSelection = false
        if panel.runModal() == .OK, let url = panel.url {
            config.customSoundPath = url.path
        }
    }
}
