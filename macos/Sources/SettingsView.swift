import SwiftUI
import UniformTypeIdentifiers

struct SettingsActions {
    var test: (AlertKind) -> Void
    var preview: (ScreenEffect, AlertKind) -> Void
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
                AlertsView(store: store, test: actions.test, preview: actions.preview)
                    .tabItem { Text("Alerts") }.tag("alerts")
                HistoryView(history: history)
                    .tabItem { Text("History") }.tag("history")
                general.tabItem { Text("General") }.tag("general")
                AboutView().tabItem { Text("About") }.tag("about")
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

/// Both alerts on one tab. Each section is shared by both alerts unless its
/// "Separate" switch is on; then a Charged / Low switch picks which one to edit.
struct AlertsView: View {
    @ObservedObject var store: Store
    let test: (AlertKind) -> Void
    let preview: (ScreenEffect, AlertKind) -> Void
    @State private var shown: [StyleSection: AlertKind] = [:]
    @State private var previewSound: NSSound?
    @State private var previewTimer: Timer?

    private static let systemSounds: [String] = {
        let files = (try? FileManager.default.contentsOfDirectory(atPath: "/System/Library/Sounds")) ?? []
        return files.map { ($0 as NSString).deletingPathExtension }.sorted()
    }()

    var body: some View {
        VStack(spacing: 8) {
            Form {
                Section("Alerts") {
                    ForEach(AlertKind.allCases, id: \.self) { kind in
                        Toggle(isOn: $store[kind].enabled) {
                            Stepper(value: $store[kind].level, in: kind.levels, step: 5) {
                                Text(kind == .full ? "Charged alert at \(store[kind].level)%"
                                                   : "Low battery alert at \(store[kind].level)%")
                            }
                        }
                    }
                }
                section(.type) { kind, config in typeRows(kind, config) }
                section(.when) { _, config in whenRows(config) }
                section(.text) { _, config in textRows(config) }
                section(.popup) { _, config in popupRows(config) }
                section(.sound) { _, config in soundRows(config) }
                Section("Low battery action") {
                    Toggle("Sleep this Mac when the battery is low", isOn: Binding(
                        get: { store.low.sleepAt != nil },
                        set: { store.low.sleepAt = $0 ? min(store.low.level, 10) : nil }))
                    if let at = store.low.sleepAt {
                        Stepper(value: Binding(get: { min(at, store.low.level) }, set: { store.low.sleepAt = $0 }),
                                in: 3...store.low.level, step: 1) {
                            Text("Sleep at \(min(at, store.low.level))%")
                        }
                        Text("A 30 second countdown with Cancel shows first. Only while on battery.")
                            .font(.caption)
                            .foregroundColor(.secondary)
                    }
                }
            }
            .formStyle(.grouped)

            HStack {
                Button("Reset to defaults") {
                    store.full = .defaultFull
                    var low = AlertConfig.defaultLow
                    for s in StyleSection.allCases where s != .text { low.copy(s, from: store.full) }
                    store.low = low
                    store.separate = [.text]
                }
                Spacer()
                Button("Test charged") { test(.full) }.disabled(!store.full.hasOutput)
                Button("Test low") { test(.low) }.disabled(!store.low.hasOutput)
            }
            .padding([.horizontal, .bottom], 8)
        }
        .onDisappear { stopPreview() }
    }

    // MARK: Shared or separate

    private func kindShown(_ section: StyleSection) -> AlertKind {
        store.separate.contains(section) ? shown[section] ?? .full : .full
    }

    /// The settings a section edits. When shared, a change is written to both alerts.
    private func config(_ section: StyleSection) -> Binding<AlertConfig> {
        let kind = kindShown(section)
        return Binding(
            get: { store[kind] },
            set: { new in
                store[kind] = new
                if !store.separate.contains(section) {
                    let other: AlertKind = kind == .full ? .low : .full
                    store[other].copy(section, from: new)
                }
            })
    }

    private func separateBinding(_ section: StyleSection) -> Binding<Bool> {
        Binding(
            get: { store.separate.contains(section) },
            set: { on in
                if on {
                    store.separate.insert(section)
                } else {
                    // Both alerts take the settings of the one being looked at.
                    let kind = kindShown(section)
                    let other: AlertKind = kind == .full ? .low : .full
                    store[other].copy(section, from: store[kind])
                    store.separate.remove(section)
                }
            })
    }

    @ViewBuilder
    private func section<Content: View>(_ section: StyleSection,
                                        @ViewBuilder content: @escaping (AlertKind, Binding<AlertConfig>) -> Content) -> some View {
        Section {
            if store.separate.contains(section) {
                Picker("Settings for", selection: Binding(get: { shown[section] ?? .full },
                                                          set: { shown[section] = $0 })) {
                    Text("Charged").tag(AlertKind.full)
                    Text("Low battery").tag(AlertKind.low)
                }
                .pickerStyle(.segmented)
                .labelsHidden()
            }
            content(kindShown(section), config(section))
            if store.separate.contains(section) {
                Text("Turn off Separate to use the \(kindShown(section) == .full ? "Charged" : "Low battery") settings for both alerts.")
                    .font(.caption)
                    .foregroundColor(.secondary)
            }
        } header: {
            HStack {
                Text(section.title)
                Spacer()
                Toggle("Separate", isOn: separateBinding(section))
                    .toggleStyle(.switch)
                    .controlSize(.mini)
                    .font(.caption)
            }
        }
    }

    // MARK: Section rows

    @ViewBuilder
    private func typeRows(_ kind: AlertKind, _ config: Binding<AlertConfig>) -> some View {
        Picker("Type", selection: Binding(
            get: { config.wrappedValue.effect != nil },
            set: { config.wrappedValue.effect = $0 ? .danger : nil })) {
            Text("Popup").tag(false)
            Text("Full-screen effect (beta)").tag(true)
        }
        if let effect = config.wrappedValue.effect {
            Picker("Effect", selection: Binding(get: { effect }, set: { config.wrappedValue.effect = $0 })) {
                ForEach(ScreenEffect.allCases) { Text($0.rawValue).tag($0) }
            }
            Picker("Show effect for", selection: Binding(
                get: { config.wrappedValue.effectSeconds ?? 30 }, set: { config.wrappedValue.effectSeconds = $0 })) {
                ForEach([10, 30, 60], id: \.self) { Text("\($0) seconds").tag($0) }
                Text("Until stopped (uses more battery)").tag(0)
            }
            .disabled(config.wrappedValue.showPopup)
            if config.wrappedValue.showPopup {
                Text("The effect stays until the message is closed with Snooze or Stop.")
                    .font(.caption)
                    .foregroundColor(.secondary)
            }
            Toggle("Bend the real screen (needs Screen Recording)", isOn: $store.bendScreen)
            if store.bendScreen && !CGPreflightScreenCaptureAccess() {
                Text("Allow ChargeAlarm in System Settings → Privacy & Security → Screen Recording, then quit and reopen it. Until then effects are drawn on top only.")
                    .font(.caption)
                    .foregroundColor(.orange)
            }
            Button("Preview for 8 seconds") { preview(effect, kind) }
            Text("Clicks pass through the effect. It also shows when you share your screen.")
                .font(.caption)
                .foregroundColor(.secondary)
        }
    }

    @ViewBuilder
    private func whenRows(_ config: Binding<AlertConfig>) -> some View {
        Toggle(config.wrappedValue.effect == nil ? "Show popup window" : "Show message with Snooze and Stop",
               isOn: config.showPopup)
        Toggle("Play alarm sound", isOn: config.playSound)
        Toggle("Show notification", isOn: config.showNotification)
        if !config.wrappedValue.hasOutput {
            Text("Nothing is selected, so this alert will do nothing.")
                .foregroundColor(.red)
        }
        Picker("Repeat", selection: config.repeatMinutes) {
            Text("Do not repeat").tag(0)
            ForEach([1, 2, 5, 10, 15], id: \.self) { Text("Every \($0) min").tag($0) }
        }
    }

    @ViewBuilder
    private func textRows(_ config: Binding<AlertConfig>) -> some View {
        TextField("Title", text: config.title)
        TextField("Message", text: config.message)
        Text("{percent} = battery now, {level} = alert level")
            .font(.caption)
            .foregroundColor(.secondary)
    }

    @ViewBuilder
    private func popupRows(_ config: Binding<AlertConfig>) -> some View {
        Group {
            // An effect always uses the standard size, so the choice is hidden then.
            if config.wrappedValue.effect == nil {
                Picker("Size", selection: config.style) {
                    ForEach(PopupStyle.allCases) { Text($0.rawValue).tag($0) }
                }
            }
            Picker("Position", selection: config.position) {
                ForEach(PopupPosition.allCases) { Text($0.rawValue).tag($0) }
            }
            .disabled(config.wrappedValue.style == .fullScreen && config.wrappedValue.effect == nil)
            Picker("Color", selection: config.accent) {
                ForEach(Accent.allCases) { Text($0.rawValue).tag($0) }
            }
        }
        .disabled(!config.wrappedValue.showPopup)
    }

    @ViewBuilder
    private func soundRows(_ config: Binding<AlertConfig>) -> some View {
        Group {
            HStack {
                Picker("Sound", selection: config.sound) {
                    ForEach(Self.systemSounds + Synth.names + [AlertConfig.customSound], id: \.self) { Text($0).tag($0) }
                }
                Button {
                    togglePreview(config.wrappedValue)
                } label: {
                    Image(systemName: previewSound == nil ? "play.fill" : "stop.fill")
                        .frame(width: 14)
                }
                .help(previewSound == nil ? "Play this sound" : "Stop")
            }
            .onChange(of: config.wrappedValue.sound) { _ in stopPreview() }
            if config.wrappedValue.sound == AlertConfig.customSound {
                HStack {
                    Text(config.wrappedValue.customSoundPath.isEmpty ? "No file chosen (Glass is used)"
                         : (config.wrappedValue.customSoundPath as NSString).lastPathComponent)
                        .lineLimit(1)
                    Spacer()
                    Button("Choose file…") { chooseSound(config) }
                }
            }
            Slider(value: config.volume, in: 0.1...1) { Text("Volume") }
            Picker("Ring for", selection: config.ringSeconds) {
                Text("One time").tag(1)
                ForEach([10, 30, 60], id: \.self) { Text("\($0) seconds").tag($0) }
            }
        }
        .disabled(!config.wrappedValue.playSound)
    }

    // MARK: Sound preview

    /// Plays the sound the way the alarm does: replayed until "Ring for" runs out.
    /// A sound longer than that still plays to its end once.
    private func togglePreview(_ config: AlertConfig) {
        if previewSound != nil { stopPreview(); return }
        guard let sound = Ringer.load(config) else { return }
        sound.volume = Float(config.volume)
        previewSound = sound
        sound.play()
        let started = Date(), ring = Double(config.ringSeconds)
        let timer = Timer(timeInterval: 0.25, repeats: true) { _ in
            guard let sound = previewSound else { return }
            if sound.isPlaying { return }
            if Date().timeIntervalSince(started) < ring { sound.play() } else { stopPreview() }
        }
        RunLoop.main.add(timer, forMode: .common)
        previewTimer = timer
    }

    private func stopPreview() {
        previewTimer?.invalidate()
        previewTimer = nil
        previewSound?.stop()
        previewSound = nil
    }

    private func chooseSound(_ config: Binding<AlertConfig>) {
        let panel = NSOpenPanel()
        panel.allowedContentTypes = [.audio]
        panel.allowsMultipleSelection = false
        if panel.runModal() == .OK, let url = panel.url {
            config.wrappedValue.customSoundPath = url.path
        }
    }
}

/// App info and credits for everything ChargeAlarm uses from other people.
struct AboutView: View {
    private struct Credit: Identifiable {
        let id = UUID()
        let title, author, license, use: String
        let url: String
    }

    private let credits = [
        Credit(title: "Eisblumen an glasscheibe (photo)", author: "Lordnikon, Wikimedia Commons",
               license: "Public domain",
               use: "Ice-fern frost in the Frozen effect.",
               url: "https://commons.wikimedia.org/wiki/File:Eisblumen_an_glasscheibe.JPG"),
        Credit(title: "Ice001 texture", author: "ambientCG",
               license: "CC0 1.0",
               use: "Ice surface lighting in the Frozen effect.",
               url: "https://ambientcg.com/view?id=Ice001"),
        Credit(title: "Noise texture pack – cracks 3", author: "OpenGameArt",
               license: "CC0",
               use: "Cracked glass in the Damaged effect.",
               url: "https://opengameart.org/content/noise-texture-pack-cracks-3-512x512png"),
    ]

    private var version: String {
        let info = Bundle.main.infoDictionary
        return "\(info?["CFBundleShortVersionString"] as? String ?? "?") (\(info?["CFBundleVersion"] as? String ?? "?"))"
    }

    var body: some View {
        Form {
            Section {
                HStack(spacing: 12) {
                    Image(nsImage: NSApp.applicationIconImage).resizable().frame(width: 48, height: 48)
                    VStack(alignment: .leading, spacing: 2) {
                        Text("ChargeAlarm").font(.title2.bold())
                        Text("Version \(version)").foregroundColor(.secondary)
                    }
                }
                Text("A free, open-source battery alarm for macOS. Released under the MIT License.")
                Link("github.com/kangfarih/ChargeAlarm", destination: URL(string: "https://github.com/kangfarih/ChargeAlarm")!)
            }

            Section("Credits") {
                ForEach(credits) { credit in
                    VStack(alignment: .leading, spacing: 3) {
                        Text(credit.title).bold()
                        Text("\(credit.author) · \(credit.license)").font(.caption)
                        Text(credit.use).font(.caption).foregroundColor(.secondary)
                        Link(credit.url, destination: URL(string: credit.url)!).font(.caption)
                    }
                    .padding(.vertical, 2)
                }
                Button("Show full license texts") {
                    if let url = Bundle.main.url(forResource: "CREDITS", withExtension: "md") {
                        NSWorkspace.shared.open(url)
                    }
                }
                Text("Alarm sounds come from macOS, and the Siren and Geiger sounds are generated by the app. All other effects are original.")
                    .font(.caption)
                    .foregroundColor(.secondary)
            }
        }
        .formStyle(.grouped)
    }
}

