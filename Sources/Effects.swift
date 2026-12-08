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
    var cursor: CGPoint? = nil    // in the coordinates of this screen

    /// Gets stronger the longer the alarm is ignored.
    var strength: Double { min(1, 0.6 + time / 50) }
}

/// A steady pseudo-random number from 0 to 1.
private func noise(_ a: Int, _ b: Int = 0) -> Double {
    var x = UInt64(bitPattern: Int64(a &* 374_761_393 &+ b &* 668_265_263 &+ 12_345))
    x = (x ^ (x >> 13)) &* 1_274_126_177
    return Double((x ^ (x >> 16)) % 10_000) / 10_000
}

enum EffectPainter {
    static func draw(_ f: EffectFrame, in context: GraphicsContext, size: CGSize) {
        var c = context
        // Everything fades out when stopped; water and robot also act out a goodbye first.
        if let ending = f.ending {
            let hold = f.effect == .water || f.effect == .robot ? 0.8 : 0
            c.opacity = max(0, 1 - max(0, ending - hold) / 0.4)
        }
        switch f.effect {
        case .danger: danger(f, c, size)
        case .radiation: radiation(f, c, size)
        case .damaged: damaged(f, c, size)
        case .oldTV: oldTV(f, c, size)
        case .frozen: frozen(f, c, size)
        case .overload: overload(f, c, size)
        case .water: water(f, c, size)
        case .lightsOut: lightsOut(f, c, size)
        case .glitch: glitch(f, c, size)
        case .darkMagic: radiation(f, c, size)   // only if Metal is unavailable
        case .robot: robot(f, c, size)
        }
    }

    // MARK: Shared shapes

    private static func vignette(_ c: GraphicsContext, _ size: CGSize, _ color: Color,
                                 opacity: Double, inner: Double = 0.45) {
        // An oval gradient that follows the shape of the screen.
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

    /// A point on an oval around the middle of the screen.
    private static func around(_ angle: Double, _ size: CGSize, _ radius: CGFloat) -> CGPoint {
        let dx = CGFloat(cos(angle)) * radius
        let dy = CGFloat(sin(angle)) * radius
        return CGPoint(x: size.width * (0.5 + dx), y: size.height * (0.5 + dy))
    }

    private static func label(_ c: GraphicsContext, _ text: String, at point: CGPoint,
                              size: CGFloat, color: Color) {
        c.draw(Text(text).font(.system(size: size, weight: .heavy, design: .monospaced))
            .foregroundColor(color), at: point)
    }

    // MARK: Effects

    private static func danger(_ f: EffectFrame, _ c: GraphicsContext, _ size: CGSize) {
        let pulse = 0.5 - 0.5 * cos(f.time * 2 * .pi * 0.8)
        vignette(c, size, .red, opacity: (0.35 + 0.55 * pulse) * f.strength, inner: 0.55 - 0.25 * pulse)
        // Moving hazard stripes along the top and bottom.
        for y in [0, size.height - 22] {
            var band = c
            band.clip(to: Path(CGRect(x: 0, y: y, width: size.width, height: 22)))
            band.fill(Path(CGRect(x: 0, y: y, width: size.width, height: 22)), with: .color(.black.opacity(0.7)))
            var x = -60 + (f.time * 40).truncatingRemainder(dividingBy: 44)
            while x < size.width + 40 {
                var stripe = Path()
                stripe.move(to: CGPoint(x: x, y: y + 22))
                stripe.addLine(to: CGPoint(x: x + 22, y: y))
                stripe.addLine(to: CGPoint(x: x + 44, y: y))
                stripe.addLine(to: CGPoint(x: x + 22, y: y + 22))
                band.fill(stripe, with: .color(.yellow.opacity(0.9)))
                x += 44
            }
        }
    }

    private static func radiation(_ f: EffectFrame, _ c: GraphicsContext, _ size: CGSize) {
        let green = Color(red: 0.45, green: 1, blue: 0.1)
        let pulse = 0.5 - 0.5 * cos(f.time * 2 * .pi * 0.4)
        vignette(c, size, green, opacity: (0.4 + 0.35 * pulse) * f.strength, inner: 0.4)
        for i in 0..<90 {
            let rise = (noise(i, 1) + f.time * (0.03 + 0.05 * noise(i, 2))).truncatingRemainder(dividingBy: 1)
            // Keep particles toward the sides, away from the work area.
            let side = noise(i, 3) * 0.2
            let x = (i % 2 == 0 ? side : 1 - side) * size.width + sin(f.time + Double(i)) * 12
            let r = 1.5 + 3 * noise(i, 4)
            c.fill(Path(ellipseIn: CGRect(x: x, y: (1 - rise) * size.height, width: r * 2, height: r * 2)),
                   with: .color(green.opacity(0.8)))
        }
        // Turning radiation symbol.
        var s = c
        s.translateBy(x: size.width / 2, y: 110)
        s.rotate(by: .radians(f.time * 0.8))
        s.fill(Path(ellipseIn: CGRect(x: -62, y: -62, width: 124, height: 124)), with: .color(.black.opacity(0.65)))
        for blade in 0..<3 {
            let start = Angle.degrees(Double(blade) * 120 - 30)
            var p = Path()
            p.addArc(center: .zero, radius: 52, startAngle: start, endAngle: start + .degrees(60), clockwise: false)
            p.addArc(center: .zero, radius: 18, startAngle: start + .degrees(60), endAngle: start, clockwise: true)
            p.closeSubpath()
            s.fill(p, with: .color(green))
        }
        s.fill(Path(ellipseIn: CGRect(x: -10, y: -10, width: 20, height: 20)), with: .color(green))
    }

    private static func damaged(_ f: EffectFrame, _ c: GraphicsContext, _ size: CGSize) {
        let blood = Color(red: 0.6, green: 0, blue: 0)
        vignette(c, size, blood, opacity: 0.55 * f.strength, inner: 0.55)
        // A "hit" from a new direction every 1.2 seconds.
        let hit = Int(f.time / 1.2)
        let fade = max(0, 1 - (f.time - Double(hit) * 1.2) / 0.9)
        let angle = noise(hit, 7) * 2 * .pi
        let from = around(angle, size, 0.55)
        c.fill(Path(CGRect(origin: .zero, size: size)),
               with: .radialGradient(Gradient(colors: [Color.red.opacity(0.8 * fade), .clear]),
                                     center: from, startRadius: 0, endRadius: size.width * 0.45))
        // Splats around the edges; one more with each hit.
        for i in 0..<min(4 + hit, 14) {
            let a = noise(i, 11) * 2 * .pi
            let center = around(a, size, 0.47)
            for d in 0..<14 {
                let r = 6 + 34 * noise(i * 31 + d, 2) * (d == 0 ? 2 : 0.6)
                let p = CGPoint(x: center.x + (noise(i * 31 + d, 3) - 0.5) * 140,
                                y: center.y + (noise(i * 31 + d, 4) - 0.5) * 110)
                c.fill(Path(ellipseIn: CGRect(x: p.x - r, y: p.y - r, width: r * 2, height: r * 2)),
                       with: .color(blood.opacity(0.5)))
            }
        }
        // Cracked glass from two corners.
        for (n, origin) in [CGPoint(x: 0, y: 0), CGPoint(x: size.width, y: size.height)].enumerated() {
            for ray in 0..<7 {
                var p = Path()
                var point = origin
                let base = Double(n) * .pi + Double(ray) / 6 * .pi / 2
                p.move(to: point)
                for step in 0..<6 {
                    let a = base + (noise(ray * 13 + step, n) - 0.5) * 0.9
                    point = CGPoint(x: point.x + cos(a) * 55, y: point.y + sin(a) * 55)
                    p.addLine(to: point)
                }
                c.stroke(p, with: .color(.white.opacity(0.55)), lineWidth: 1.4)
            }
        }
    }

    private static func oldTV(_ f: EffectFrame, _ c: GraphicsContext, _ size: CGSize) {
        let tick = Int(f.time * 12)
        c.fill(Path(CGRect(origin: .zero, size: size)),
               with: .color(Color(red: 0.5, green: 0.45, blue: 0.3).opacity(0.16 + 0.02 * noise(tick))))
        var lines = Path()
        for y in stride(from: 0, to: size.height, by: 4) {
            lines.addRect(CGRect(x: 0, y: y, width: size.width, height: 1.5))
        }
        c.fill(lines, with: .color(.black.opacity(0.22)))
        var light = Path(), dark = Path()
        for i in 0..<1400 {
            let r = CGRect(x: noise(i, tick) * size.width, y: noise(i + 5000, tick) * size.height,
                           width: 2 + 4 * noise(i, 3), height: 2)
            if i % 2 == 0 { light.addRect(r) } else { dark.addRect(r) }
        }
        c.fill(light, with: .color(.white.opacity(0.45 * f.strength)))
        c.fill(dark, with: .color(.black.opacity(0.45 * f.strength)))
        let bandY = (f.time * 0.22).truncatingRemainder(dividingBy: 1) * (size.height + 200) - 200
        c.fill(Path(CGRect(x: 0, y: bandY, width: size.width, height: 140)),
               with: .linearGradient(Gradient(colors: [.clear, .white.opacity(0.18), .clear]),
                                     startPoint: CGPoint(x: 0, y: bandY),
                                     endPoint: CGPoint(x: 0, y: bandY + 140)))
        vignette(c, size, .black, opacity: 0.8, inner: 0.55)
        label(c, f.kind == .full ? "NO SIGNAL — UNPLUG" : "NO SIGNAL — PLUG IN",
              at: CGPoint(x: size.width / 2, y: 70), size: 28, color: .white.opacity(0.85))
    }

    private static func frozen(_ f: EffectFrame, _ c: GraphicsContext, _ size: CGSize) {
        let ice = Color(red: 0.7, green: 0.9, blue: 1)
        let grow = min(1, 0.35 + f.time / 8)
        vignette(c, size, ice, opacity: 0.85 * grow, inner: 0.75 - 0.3 * grow)
        func branch(_ path: inout Path, _ from: CGPoint, _ angle: Double, _ length: Double, _ depth: Int) {
            let to = CGPoint(x: from.x + cos(angle) * length, y: from.y + sin(angle) * length)
            path.move(to: from)
            path.addLine(to: to)
            guard depth > 0 else { return }
            let mid = CGPoint(x: (from.x + to.x) / 2, y: (from.y + to.y) / 2)
            branch(&path, mid, angle + 0.8, length * 0.55, depth - 1)
            branch(&path, mid, angle - 0.8, length * 0.55, depth - 1)
            branch(&path, to, angle + (noise(Int(length), depth) - 0.5), length * 0.65, depth - 1)
        }
        var frost = Path()
        for i in 0..<36 {
            let p = noise(i, 21), edge = i % 4
            let from = edge == 0 ? CGPoint(x: p * size.width, y: 0)
                : edge == 1 ? CGPoint(x: size.width, y: p * size.height)
                : edge == 2 ? CGPoint(x: p * size.width, y: size.height)
                : CGPoint(x: 0, y: p * size.height)
            let inward = [Double.pi / 2, .pi, -.pi / 2, 0][edge]
            branch(&frost, from, inward + noise(i, 22) - 0.5, (40 + 90 * noise(i, 23)) * grow, 3)
        }
        c.stroke(frost, with: .color(Color(red: 0.35, green: 0.6, blue: 0.85).opacity(0.6)), lineWidth: 3.5)
        c.stroke(frost, with: .color(.white), lineWidth: 1.5)
        for i in 0..<60 {
            let fall = (noise(i, 24) + f.time * (0.04 + 0.05 * noise(i, 25))).truncatingRemainder(dividingBy: 1)
            let x = noise(i, 26) * size.width + sin(f.time + Double(i)) * 18
            c.fill(Path(ellipseIn: CGRect(x: x, y: fall * size.height, width: 5, height: 5)),
                   with: .color(.white.opacity(0.8)))
        }
    }

    private static func overload(_ f: EffectFrame, _ c: GraphicsContext, _ size: CGSize) {
        let electric = Color(red: 0.35, green: 0.75, blue: 1)
        vignette(c, size, electric, opacity: 0.45 * f.strength, inner: 0.65)
        let tick = Int(f.time * 10)
        let w = size.width, h = size.height
        // Point at distance `d` along the screen border.
        func border(_ d: Double, _ inset: Double) -> CGPoint {
            var d = d.truncatingRemainder(dividingBy: 2 * (w + h))
            if d < w { return CGPoint(x: d, y: inset) }
            d -= w
            if d < h { return CGPoint(x: w - inset, y: d) }
            d -= h
            if d < w { return CGPoint(x: w - d, y: h - inset) }
            return CGPoint(x: inset, y: h - (d - w))
        }
        for arc in 0..<9 {
            let start = noise(arc, tick / 3) * 2 * (w + h)
            var p = Path()
            p.move(to: border(start, 6))
            for step in 1...14 {
                p.addLine(to: border(start + Double(step) * 24, 6 + 46 * noise(arc * 50 + step, tick)))
            }
            c.stroke(p, with: .color(electric.opacity(0.5)), lineWidth: 9)
            c.stroke(p, with: .color(.white), lineWidth: 2)
        }
        label(c, "⚡ \(f.percent)% ⚡", at: CGPoint(x: w / 2, y: 80), size: 44, color: electric)
    }

    private static func water(_ f: EffectFrame, _ c: GraphicsContext, _ size: CGSize) {
        let color: Color = f.kind == .full ? Color(red: 0.1, green: 0.75, blue: 0.5) : .orange
        let rise = min(1, f.time / 3)
        let drain = f.ending.map { max(0, 1 - $0 / 1.1) } ?? 1
        let level = size.height * (1 - Double(f.percent) / 100 * 0.9 * rise * drain)
        for (n, alpha) in [(0, 0.2), (1, 0.28)] {
            var p = Path()
            p.move(to: CGPoint(x: 0, y: size.height))
            for x in stride(from: 0, through: size.width + 12, by: 12) {
                let y = level + sin(x / (90 + Double(n) * 40) + f.time * (1.6 - Double(n) * 0.5)) * 13 + Double(n) * 9
                p.addLine(to: CGPoint(x: x, y: y))
            }
            p.addLine(to: CGPoint(x: size.width, y: size.height))
            p.closeSubpath()
            c.fill(p, with: .color(color.opacity(alpha)))
        }
        for i in 0..<40 {
            let up = (noise(i, 31) + f.time * (0.06 + 0.1 * noise(i, 32))).truncatingRemainder(dividingBy: 1)
            let y = size.height - up * (size.height - level)
            let r = 3 + 7 * noise(i, 33)
            c.stroke(Path(ellipseIn: CGRect(x: noise(i, 34) * size.width, y: y, width: r, height: r)),
                     with: .color(.white.opacity(0.7)), lineWidth: 1.5)
        }
        label(c, "\(f.percent)%", at: CGPoint(x: size.width / 2, y: max(70, level - 50)),
              size: 56, color: color)
    }

    private static func lightsOut(_ f: EffectFrame, _ c: GraphicsContext, _ size: CGSize) {
        let dark = 0.9 * min(1, 0.35 + f.time / 6)
        let center = f.cursor ?? CGPoint(x: size.width / 2, y: size.height / 2)
        c.fill(Path(CGRect(origin: .zero, size: size)),
               with: .radialGradient(Gradient(colors: [.clear, .black.opacity(dark)]),
                                     center: center, startRadius: 110, endRadius: 300))
        label(c, f.kind == .full ? "Unplug me to turn the lights on" : "Power is running out…",
              at: CGPoint(x: size.width / 2, y: 70), size: 22, color: .white.opacity(0.8))
    }

    private static func glitch(_ f: EffectFrame, _ c: GraphicsContext, _ size: CGSize) {
        // Short bursts with calm gaps.
        let tick = Int(f.time * 8)
        let burst = noise(tick / 4, 41) > 0.35
        for i in 0..<(burst ? 34 : 5) {
            let color: Color = [.red, .green, .blue, .purple, .white][i % 5]
            let y = noise(i, tick) * size.height
            let wide = noise(i + 100, tick)
            let x = noise(i + 200, tick) * size.width - 100
            c.fill(Path(CGRect(x: x, y: y, width: 60 + wide * wide * 700, height: 2 + 20 * noise(i, 42))),
                   with: .color(color.opacity(0.45 * f.strength)))
        }
        let shift = burst ? (noise(tick, 43) - 0.5) * 24 : 0
        let text = f.kind == .full ? "SYSTEM OVERCHARGE" : "POWER FAILURE"
        let at = CGPoint(x: size.width / 2, y: 90)
        label(c, text, at: CGPoint(x: at.x + shift, y: at.y), size: 40, color: .red.opacity(0.8))
        label(c, text, at: CGPoint(x: at.x - shift, y: at.y + 3), size: 40, color: .blue.opacity(0.8))
        label(c, text, at: at, size: 40, color: .white)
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
    let screen: NSRect
    @ObservedObject var state: EffectState

    var body: some View {
        let still = NSWorkspace.shared.accessibilityDisplayShouldReduceMotion
        TimelineView(.animation(minimumInterval: 1.0 / 30)) { timeline in
            Canvas { context, size in
                let mouse = NSEvent.mouseLocation
                let frame = EffectFrame(
                    effect: effect, kind: kind, percent: percent,
                    // Reduce Motion shows one steady picture.
                    time: still ? 10 : timeline.date.timeIntervalSince(started),
                    ending: state.endedAt.map { timeline.date.timeIntervalSince($0) },
                    cursor: CGPoint(x: mouse.x - screen.minX, y: screen.maxY - mouse.y))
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
                    effect: effect, kind: kind, percent: percent, started: started,
                    screen: screen.frame, state: state))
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
