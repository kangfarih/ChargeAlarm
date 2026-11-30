import AppKit

// Draws the app icon into an .iconset folder: swift make-icon.swift <folder>
let folder = CommandLine.arguments[1]

func draw(_ px: Int) -> Data {
    let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: px, pixelsHigh: px,
                               bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true,
                               isPlanar: false, colorSpaceName: .deviceRGB,
                               bytesPerRow: 0, bitsPerPixel: 0)!
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
    let s = CGFloat(px) / 1024

    func rounded(_ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat, _ r: CGFloat) -> NSBezierPath {
        NSBezierPath(roundedRect: NSRect(x: x * s, y: y * s, width: w * s, height: h * s),
                     xRadius: r * s, yRadius: r * s)
    }

    NSGradient(starting: NSColor(red: 0.10, green: 0.62, blue: 0.38, alpha: 1),
               ending: NSColor(red: 0.28, green: 0.82, blue: 0.48, alpha: 1))!
        .draw(in: rounded(100, 100, 824, 824, 185), angle: 90)

    NSColor.white.setStroke()
    NSColor.white.setFill()
    let body = rounded(232, 362, 510, 300, 66)
    body.lineWidth = 40 * s
    body.stroke()
    rounded(770, 450, 44, 124, 20).fill()
    rounded(282, 412, 328, 200, 28).fill()   // roughly 80% full

    NSGraphicsContext.restoreGraphicsState()
    return rep.representation(using: .png, properties: [:])!
}

for size in [16, 32, 128, 256, 512] {
    try! draw(size).write(to: URL(fileURLWithPath: "\(folder)/icon_\(size)x\(size).png"))
    try! draw(size * 2).write(to: URL(fileURLWithPath: "\(folder)/icon_\(size)x\(size)@2x.png"))
}
