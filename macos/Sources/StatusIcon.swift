import AppKit

enum StatusIcon {
    /// A battery with the percentage inside, plus a bolt when the charger is connected.
    /// It is a template image, so macOS colors it to match light and dark menu bars.
    static func percentage(_ percent: Int, pluggedIn: Bool) -> NSImage {
        let boltWidth: CGFloat = pluggedIn ? 9 : 0
        let size = NSSize(width: boltWidth + 28, height: 16)

        let image = NSImage(size: size, flipped: false) { _ in
            NSColor.black.set()

            if pluggedIn, let bolt = NSImage(systemSymbolName: "bolt.fill", accessibilityDescription: nil) {
                bolt.draw(in: NSRect(x: 0, y: 3, width: 7, height: 10))
            }

            let body = NSRect(x: boltWidth + 0.5, y: 1.5, width: 24, height: 13)
            let outline = NSBezierPath(roundedRect: body, xRadius: 3.5, yRadius: 3.5)
            outline.lineWidth = 1
            outline.stroke()
            NSBezierPath(roundedRect: NSRect(x: body.maxX + 1.5, y: 5.5, width: 2, height: 5),
                         xRadius: 1, yRadius: 1).fill()

            let text = NSAttributedString(string: "\(percent)", attributes: [
                .font: NSFont.monospacedDigitSystemFont(ofSize: 9.5, weight: .bold),
                .foregroundColor: NSColor.black,
            ])
            let textSize = text.size()
            text.draw(at: NSPoint(x: body.midX - textSize.width / 2,
                                  y: body.midY - textSize.height / 2))
            return true
        }
        image.isTemplate = true
        image.accessibilityDescription = "Battery \(percent)%"
        return image
    }
}
