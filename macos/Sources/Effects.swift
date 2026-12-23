import AppKit
import SwiftUI

enum ScreenEffect: String, Codable, CaseIterable, Identifiable {
    case danger = "Danger siren"
    case radiation = "Radiation"
    case damaged = "Damaged"
    case oldTV = "Old machine"
    case frozen = "Frozen"
    case overload = "Power overload"
    case water = "Water filling"
    case lightsOut = "Lights out"
    case glitch = "Glitch"
    case darkMagic = "Dark magic"
    case chaosMagic = "Chaos magic"
    case sorcererMagic = "Sorcerer magic"
    case robot = "Robot visitor"
    var id: String { rawValue }
}

/// Everything needed to draw one frame.
struct EffectFrame {
    var effect: ScreenEffect
    var kind: AlertKind
    var percent: Int
    var time: Double              // seconds since the effect started
    var ending: Double? = nil     // seconds since it was told to stop

    /// Gets stronger the longer the alarm is ignored.
    var strength: Double { min(1, 0.6 + time / 50) }
}

/// Draws Robot visitor, and a simple glow for the shader effects in case Metal
/// cannot be used on this Mac.
enum EffectPainter {
    static func draw(_ f: EffectFrame, in context: GraphicsContext, size: CGSize) {
        var c = context
        // Everything fades out when stopped; the robot waves goodbye first.
        if let ending = f.ending {
            let hold = f.effect == .robot ? 0.8 : 0
            c.opacity = max(0, 1 - max(0, ending - hold) / 0.4)
        }
        if f.effect == .robot {
            robot(f, c, size)
        } else {
            glow(f, c, size)
        }
    }

    /// A pulsing glow around the screen edges, in the effect's colour.
    private static func glow(_ f: EffectFrame, _ c: GraphicsContext, _ size: CGSize) {
        let color: Color
        switch f.effect {
        case .radiation, .darkMagic: color = .green
        case .chaosMagic: color = Color(red: 0.9, green: 0.1, blue: 0.2)
        case .sorcererMagic: color = .orange
        case .frozen, .water: color = .cyan
        case .overload: color = Color(red: 0.6, green: 0.8, blue: 1)
        case .lightsOut, .oldTV: color = .black
        default: color = .red
        }
        let pulse = 0.5 - 0.5 * cos(f.time * 2 * .pi * 0.8)
        let opacity = (0.35 + 0.55 * pulse) * f.strength
        let inner = 0.55 - 0.25 * pulse
        var g = c
        g.translateBy(x: size.width / 2, y: size.height / 2)
        g.scaleBy(x: size.width / 2, y: size.height / 2)
        g.fill(Path(CGRect(x: -1, y: -1, width: 2, height: 2)),
               with: .radialGradient(Gradient(stops: [
                   .init(color: color.opacity(0), location: inner / 1.4),
                   .init(color: color.opacity(opacity * 0.55), location: 0.78),
                   .init(color: color.opacity(opacity), location: 1)]),
                   center: .zero, startRadius: 0, endRadius: 1.4))
    }

    private static func robot(_ f: EffectFrame, _ c: GraphicsContext, _ size: CGSize) {
        let leaving = f.ending != nil
        let walking = f.time < 3 && !leaving
        let x = -90 + min(1, f.time / 3) * (size.width * 0.28 + 90)
        let bob = walking ? abs(sin(f.time * 8)) * 8 : sin(f.time * 2) * 3
        var r = c
        r.translateBy(x: x, y: size.height - 40 - bob)   // origin is between the feet
        let body = f.kind == .full ? Color(red: 0.35, green: 0.75, blue: 0.95) : Color(red: 0.95, green: 0.65, blue: 0.3)
        let ink = Color(red: 0.1, green: 0.12, blue: 0.2)

        func box(_ rect: CGRect, _ radius: CGFloat, _ color: Color) {
            let p = Path(roundedRect: rect, cornerRadius: radius)
            r.fill(p, with: .color(color))
            r.stroke(p, with: .color(ink), lineWidth: 3)
        }
        func limb(_ from: CGPoint, _ to: CGPoint) {
            var p = Path()
            p.move(to: from)
            p.addLine(to: to)
            r.stroke(p, with: .color(ink), style: StrokeStyle(lineWidth: 16, lineCap: .round))
            r.stroke(p, with: .color(body), style: StrokeStyle(lineWidth: 10, lineCap: .round))
        }
        let step = walking ? sin(f.time * 8) * 14 : 0
        limb(CGPoint(x: -24, y: -50), CGPoint(x: -26 + step, y: -8))
        limb(CGPoint(x: 24, y: -50), CGPoint(x: 26 - step, y: -8))
        box(CGRect(x: -48, y: -130, width: 96, height: 86), 24, body)
        // Left arm hangs; right arm waves goodbye or knocks.
        limb(CGPoint(x: -46, y: -108), CGPoint(x: -68, y: -70 + (f.kind == .low ? 8 : 0)))
        let wave = leaving ? sin(f.time * 14) * 18 : (walking ? 0 : max(0, sin(f.time * 5)) * 14)
        limb(CGPoint(x: 46, y: -108), CGPoint(x: 74 + wave, y: leaving ? -170 : -128))
        box(CGRect(x: -60, y: -224, width: 120, height: 92), 32, body)
        box(CGRect(x: -45, y: -208, width: 90, height: 60), 18, ink)
        var antenna = Path()
        antenna.move(to: CGPoint(x: 0, y: -224))
        antenna.addLine(to: CGPoint(x: 0, y: -248))
        r.stroke(antenna, with: .color(ink), lineWidth: 4)
        r.fill(Path(ellipseIn: CGRect(x: -9, y: -264, width: 18, height: 18)),
               with: .color(f.kind == .full ? .green : .red))
        let blink = f.time.truncatingRemainder(dividingBy: 3) < 0.15
        let tired = f.kind == .low && !leaving
        for eye in [-20.0, 20.0] {
            let h: Double = blink ? 3 : tired ? 7 : 18
            r.fill(Path(roundedRect: CGRect(x: eye - 7, y: -188 - h / 2, width: 14, height: h), cornerRadius: 6),
                   with: .color(.cyan))
        }
        var mouth = Path()
        mouth.move(to: CGPoint(x: -14, y: -166))
        mouth.addQuadCurve(to: CGPoint(x: 14, y: -166), control: CGPoint(x: 0, y: tired ? -176 : -154))
        r.stroke(mouth, with: .color(.cyan), style: StrokeStyle(lineWidth: 4, lineCap: .round))
        // Battery gauge on the chest.
        box(CGRect(x: -30, y: -108, width: 60, height: 28), 6, .white)
        r.fill(Path(roundedRect: CGRect(x: -26, y: -104, width: 52 * Double(f.percent) / 100, height: 20), cornerRadius: 3),
               with: .color(f.kind == .full ? .green : .red))

        guard !walking else { return }
        let words = leaving ? "Thank you! Bye!" : f.kind == .full ? "I'm so full… unplug me?" : "So hungry… plug me in?"
        let bubble = CGRect(x: 50, y: -318, width: 300, height: 56)
        box(bubble, 22, .white)
        r.draw(Text(words).font(.system(size: 20, weight: .bold, design: .rounded)).foregroundColor(ink),
               at: CGPoint(x: bubble.midX, y: bubble.midY))
    }
}

// MARK: - Overlay windows

private final class EffectState: ObservableObject {
    @Published var endedAt: Date?
}

private struct EffectView: View {
    let effect: ScreenEffect
    let kind: AlertKind
    let percent: Int
    let started: Date
    @ObservedObject var state: EffectState

    var body: some View {
        let still = NSWorkspace.shared.accessibilityDisplayShouldReduceMotion
        TimelineView(.animation(minimumInterval: 1.0 / 30)) { timeline in
            Canvas { context, size in
                let frame = EffectFrame(
                    effect: effect, kind: kind, percent: percent,
                    // Reduce Motion shows one steady picture.
                    time: still ? 10 : timeline.date.timeIntervalSince(started),
                    ending: state.endedAt.map { timeline.date.timeIntervalSince($0) })
                EffectPainter.draw(frame, in: context, size: size)
            }
        }
        .ignoresSafeArea()
    }
}

/// Shows an effect over every screen. The mouse and keyboard pass straight through.
final class EffectOverlay {
    private var panels: [NSPanel] = []
    private var state: EffectState?
    private var timer: Timer?
    private var shaderViews: [ShaderEffectView] = []

    /// `seconds` of 0 keeps the effect until `stop()`.
    func start(_ effect: ScreenEffect, kind: AlertKind, percent: Int, seconds: Int, bendScreen: Bool = false) {
        stop()
        let state = EffectState()
        let started = Date()
        panels = NSScreen.screens.map { screen in
            let panel = NSPanel(contentRect: screen.frame, styleMask: [.borderless, .nonactivatingPanel],
                                backing: .buffered, defer: false)
            panel.isOpaque = false
            panel.backgroundColor = .clear
            panel.hasShadow = false
            panel.ignoresMouseEvents = true
            panel.level = .statusBar
            panel.hidesOnDeactivate = false
            panel.isReleasedWhenClosed = false
            panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .stationary, .ignoresCycle]
            if let shader = ShaderEffectView(effect: effect, kind: kind, percent: percent, started: started,
                                                  screen: screen, live: bendScreen) {
                shaderViews.append(shader)
                panel.contentView = shader
            } else {
                panel.contentView = NSHostingView(rootView: EffectView(
                    effect: effect, kind: kind, percent: percent, started: started, state: state))
            }
            panel.setFrame(screen.frame, display: true)
            panel.orderFrontRegardless()
            return panel
        }
        self.state = state
        if seconds > 0 {
            let timer = Timer(timeInterval: Double(seconds), repeats: false) { [weak self] _ in self?.stop() }
            RunLoop.main.add(timer, forMode: .common)
            self.timer = timer
        }
    }

    func stop() {
        timer?.invalidate()
        timer = nil
        state?.endedAt = Date()
        let views = shaderViews
        views.forEach { $0.endedAt = Date() }
        shaderViews = []
        state = nil
        let leaving = panels
        panels = []
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.3) {
            views.forEach { $0.stopFeed() }
            leaving.forEach { $0.close() }
        }
    }
}
