import AppKit
import SwiftUI

// MARK: - Sound

/// Plays a sound repeatedly for `ringSeconds`, then again every `repeatMinutes`.
final class Ringer {
    private var timer: Timer?
    private var sound: NSSound?
    private var started = Date()
    private var burst = 0

    func start(_ config: AlertConfig, onRepeat: @escaping () -> Void) {
        stop()
        if config.playSound { sound = Ringer.load(config) }
        sound?.volume = Float(config.volume)
        started = Date()
        burst = 0
        sound?.play()

        let timer = Timer(timeInterval: 3, repeats: true) { [weak self] _ in
            guard let self else { return }
            var elapsed = Date().timeIntervalSince(self.started)
            if config.repeatMinutes > 0 {
                let cycle = Double(config.repeatMinutes * 60)
                let number = Int(elapsed / cycle)
                if number > self.burst {
                    self.burst = number
                    onRepeat()
                }
                elapsed = elapsed.truncatingRemainder(dividingBy: cycle)
            }
            if elapsed < Double(config.ringSeconds), self.sound?.isPlaying == false {
                self.sound?.play()
            } else if elapsed >= Double(config.ringSeconds) {
                self.sound?.stop()
            }
        }
        RunLoop.main.add(timer, forMode: .common)
        self.timer = timer
    }

    func stop() {
        timer?.invalidate()
        timer = nil
        sound?.stop()
        sound = nil
    }

    static func load(_ config: AlertConfig) -> NSSound? {
        if config.sound == AlertConfig.customSound,
           let custom = NSSound(contentsOfFile: config.customSoundPath, byReference: true) {
            return custom
        }
        // A missing custom file falls back to a system sound, so the alarm is never silent.
        let name = config.sound == AlertConfig.customSound ? "Glass" : config.sound
        return Synth.sound(named: name) ?? NSSound(named: name)?.copy() as? NSSound
    }
}

// MARK: - Popup

struct PopupView: View {
    let kind: AlertKind
    let config: AlertConfig
    let title: String
    let message: String
    let snoozeMinutes: Int
    let isTest: Bool
    let onSnooze: () -> Void
    let onStop: () -> Void

    private var scale: CGFloat { config.style == .standard ? 1 : config.style == .large ? 1.5 : 2.2 }

    var body: some View {
        VStack(spacing: 12 * scale) {
            Image(systemName: kind == .full ? "battery.100.bolt" : "battery.25")
                .font(.system(size: 36 * scale))
                .foregroundColor(config.accent.color)
            Text(title)
                .font(.system(size: 20 * scale, weight: .bold))
            Text(message)
                .font(.system(size: 13 * scale))
                .foregroundColor(.secondary)
            if isTest {
                Text("Test alarm").font(.caption).foregroundColor(.secondary)
            }
            HStack(spacing: 12) {
                Button("Snooze \(snoozeMinutes) min", action: onSnooze)
                Button(kind.stopTitle, action: onStop)
            }
            .controlSize(.large)
        }
        .multilineTextAlignment(.center)
        .fixedSize(horizontal: false, vertical: true)
        .padding(24)
        .frame(width: config.style == .standard ? 360 : config.style == .large ? 540 : 800)
        .frame(maxWidth: config.style == .fullScreen ? .infinity : nil,
               maxHeight: config.style == .fullScreen ? .infinity : nil)
        .background(Color(nsColor: .windowBackgroundColor))
        .overlay(Rectangle().strokeBorder(config.accent.color,
                                          lineWidth: config.style == .fullScreen ? 16 : 4))
    }
}

private final class PopupPanel: NSPanel {
    override var canBecomeKey: Bool { true }
}

/// Lets the buttons react to the first click, even when another app is in front.
private final class ClickThroughHostingView<Content: View>: NSHostingView<Content> {
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
}

enum Popup {
    static func make(_ view: PopupView) -> NSPanel {
        let host = ClickThroughHostingView(rootView: view)
        let panel = PopupPanel(contentRect: .zero, styleMask: [.borderless, .nonactivatingPanel],
                               backing: .buffered, defer: false)
        panel.contentView = host
        // Above the screen effect, so its buttons stay clear and clickable.
        panel.level = view.config.effect != nil ? NSWindow.Level(rawValue: NSWindow.Level.statusBar.rawValue + 1)
            : view.config.style == .fullScreen ? .statusBar : .floating
        panel.hidesOnDeactivate = false
        panel.isReleasedWhenClosed = false
        panel.hasShadow = true
        panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]

        let screen = NSScreen.main ?? NSScreen.screens[0]
        if view.config.style == .fullScreen {
            panel.setFrame(screen.frame, display: true)
        } else {
            let size = host.fittingSize
            let area = screen.visibleFrame
            let origin = view.config.position == .center
                ? NSPoint(x: area.midX - size.width / 2, y: area.midY - size.height / 2)
                : NSPoint(x: area.maxX - size.width - 16, y: area.maxY - size.height - 16)
            panel.setFrame(NSRect(origin: origin, size: size), display: true)
        }
        panel.orderFrontRegardless()
        return panel
    }
}
