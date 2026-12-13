import AppKit
import SwiftUI

private final class Countdown: ObservableObject {
    @Published var seconds: Int
    init(_ seconds: Int) { self.seconds = seconds }
}

private struct SleepView: View {
    @ObservedObject var countdown: Countdown
    let percent: Int
    let onCancel: () -> Void

    var body: some View {
        VStack(spacing: 12) {
            Image(systemName: "powersleep").font(.system(size: 32)).foregroundColor(.orange)
            Text("Sleeping in \(countdown.seconds) s").font(.system(size: 18, weight: .bold))
            Text("Battery is at \(percent)%.").font(.system(size: 13)).foregroundColor(.secondary)
            Button("Cancel", action: onCancel).controlSize(.large)
        }
        .padding(24)
        .frame(width: 300)
        .background(Color(nsColor: .windowBackgroundColor))
        .overlay(Rectangle().strokeBorder(Color.orange, lineWidth: 4))
    }
}

private final class SleepPanel: NSPanel {
    override var canBecomeKey: Bool { true }
}

/// Puts the Mac to sleep after a short countdown that the user can cancel.
final class Sleeper {
    static let countdownSeconds = 30

    private var panel: NSPanel?
    private var timer: Timer?
    /// True after Cancel or a sleep, until the battery recovers, so the countdown does not come back
    /// straight away, for example when the user wakes the Mac without plugging in.
    private(set) var done = false

    var counting: Bool { panel != nil }

    func start(percent: Int) {
        guard panel == nil else { return }
        let countdown = Countdown(Self.countdownSeconds)
        let host = NSHostingView(rootView: SleepView(countdown: countdown, percent: percent) { [weak self] in
            self?.done = true
            self?.stop()
        })
        let panel = SleepPanel(contentRect: .zero, styleMask: [.borderless, .nonactivatingPanel],
                               backing: .buffered, defer: false)
        panel.contentView = host
        panel.level = NSWindow.Level(rawValue: NSWindow.Level.statusBar.rawValue + 2)
        panel.hidesOnDeactivate = false
        panel.isReleasedWhenClosed = false
        panel.hasShadow = true
        panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
        let size = host.fittingSize
        let area = (NSScreen.main ?? NSScreen.screens[0]).visibleFrame
        panel.setFrame(NSRect(x: area.midX - size.width / 2, y: area.midY - size.height / 2,
                              width: size.width, height: size.height), display: true)
        panel.orderFrontRegardless()
        self.panel = panel

        let timer = Timer(timeInterval: 1, repeats: true) { [weak self] _ in
            countdown.seconds -= 1
            if countdown.seconds <= 0 {
                self?.done = true
                self?.stop()
                Self.sleepNow()
            }
        }
        RunLoop.main.add(timer, forMode: .common)
        self.timer = timer
    }

    /// Closes the countdown without sleeping.
    func stop() {
        timer?.invalidate()
        timer = nil
        panel?.close()
        panel = nil
    }

    /// Called when the battery is no longer low, so a later drop can sleep again.
    func reset() {
        stop()
        done = false
    }

    private static func sleepNow() {
        let process = Process()
        process.executableURL = URL(fileURLWithPath: "/usr/bin/pmset")
        process.arguments = ["sleepnow"]
        try? process.run()
    }
}
