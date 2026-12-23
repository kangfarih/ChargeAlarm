// Puts a see-through effect picture over a dark backdrop and saves it as a small JPEG.
//   flatten <in.png> <out.jpg> <height>      (used by tools/effects/thumbs.mjs)
import AppKit

let a = CommandLine.arguments
guard a.count == 4, let height = Int(a[3]), let image = NSImage(contentsOfFile: a[1]), let cg = image.cgImage(forProposedRect: nil, context: nil, hints: nil) else {
    print("usage: flatten <in.png> <out.jpg> <height>"); exit(2)
}
let width = cg.width * height / cg.height
let ctx = CGContext(data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(),
                    bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
ctx.setFillColor(CGColor(red: 0.09, green: 0.10, blue: 0.13, alpha: 1))
ctx.fill(CGRect(x: 0, y: 0, width: width, height: height))
ctx.interpolationQuality = .high
ctx.draw(cg, in: CGRect(x: 0, y: 0, width: width, height: height))
let rep = NSBitmapImageRep(cgImage: ctx.makeImage()!)
try! rep.representation(using: .jpeg, properties: [.compressionFactor: 0.8])!.write(to: URL(fileURLWithPath: a[2]))
