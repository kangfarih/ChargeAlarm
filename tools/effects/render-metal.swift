// Renders every shader effect with Metal into PNG files, for comparing with the web editor.
//   swift tools/effects/render-metal.swift <generated.metal> <outdir> [rrggbb]      (run from the repo root)
// With a colour, draws each effect the way the full-screen alarm does: over that alert colour (used by thumbs.mjs).
// Uniforms match tools/effects/render-web.mjs: 360x780, painted mode, 80%, full alert.
import AppKit
import Metal
import MetalKit

struct U { var size: SIMD2<Float>; var time: Float; var strength: Float; var fade: Float; var kind: Float; var percent: Float; var live: Float; var cursor: SIMD2<Float> }

let root = URL(fileURLWithPath: FileManager.default.currentDirectoryPath) // run from the repo root
let args = Array(CommandLine.arguments.dropFirst())
guard args.count >= 2 else { print("usage: render-metal.swift <generated.metal> <outdir>"); exit(2) }
let source = try! String(contentsOfFile: args[0], encoding: .utf8)
let outDir = URL(fileURLWithPath: args[1])
try? FileManager.default.createDirectory(at: outDir, withIntermediateDirectories: true)

let device = MTLCreateSystemDefaultDevice()!
let library: MTLLibrary
do { library = try device.makeLibrary(source: source, options: nil) } catch { print("METAL COMPILE ERROR:\n\(error)"); exit(1) }
let queue = device.makeCommandQueue()!
let W = 360, H = 780
let times: [Float] = args.count > 2 ? [2.5, 3, 4, 5.5, 8] : [3, 8]

let index = try! JSONSerialization.jsonObject(with: Data(contentsOf: root.appendingPathComponent("effects/index.json"))) as! [String: Any]
let loader = MTKTextureLoader(device: device)
let blankDesc = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .bgra8Unorm, width: 1, height: 1, mipmapped: false)
let blank = device.makeTexture(descriptor: blankDesc)!

/// The alarm's background, as EffectView.backdropPicture draws it on Android.
func backdropPicture(_ hex: String) -> CGImage {
    let v = Int(hex, radix: 16)!
    let c = [v >> 16 & 255, v >> 8 & 255, v & 255].map { CGFloat($0) / 255 }
    let w = CGFloat(W), h = CGFloat(H), rgb = CGColorSpaceCreateDeviceRGB()
    let g = CGContext(data: nil, width: W, height: H, bitsPerComponent: 8, bytesPerRow: 0, space: rgb,
                      bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
    g.translateBy(x: 0, y: h); g.scaleBy(x: 1, y: -1)       // y goes down, as on Android
    func fade(_ from: [CGFloat], _ to: [CGFloat]) -> CGGradient {
        CGGradient(colorSpace: rgb, colorComponents: from + to, locations: [0, 1], count: 2)!
    }
    g.drawLinearGradient(fade(c + [1], c.map { $0 * 0.18 } + [1]), start: .zero, end: CGPoint(x: w * 0.6, y: h),
                         options: [.drawsBeforeStartLocation, .drawsAfterEndLocation])
    for (x, y, r) in [(0.15, 0.12, 150.0), (0.9, 0.32, 120), (0.25, 0.68, 170), (0.8, 0.86, 130), (0.55, 0.5, 90)] {
        let at = CGPoint(x: x * w, y: y * h)
        g.drawRadialGradient(fade([1, 1, 1, 0.25], [1, 1, 1, 0]), startCenter: at, startRadius: 0, endCenter: at, endRadius: r, options: [])
    }
    g.setStrokeColor(CGColor(red: 1, green: 1, blue: 1, alpha: 0.133)); g.setLineWidth(2)
    for i in 1...9 { let r = CGFloat(i) * 48; g.strokeEllipse(in: CGRect(x: w / 2 - r, y: h * 0.38 - r, width: r * 2, height: r * 2)) }
    return g.makeImage()!
}
let backdrop = args.count > 2 ? backdropPicture(args[2]) : nil
let screen = try! backdrop.map { try loader.newTexture(cgImage: $0, options: [.SRGB: false]) } ?? blank

for id in index["order"] as! [String] {
    let m = try! JSONSerialization.jsonObject(with: Data(contentsOf: root.appendingPathComponent("effects/fx/\(id)/effect.json"))) as! [String: Any]
    if m["native"] as? Bool == true { continue }
    let textures: [MTLTexture] = ((m["textures"] as? [[String: Any]]) ?? []).map {
        try! loader.newTexture(URL: root.appendingPathComponent("shared/textures/\($0["file"] as! String)"), options: [.SRGB: false])
    }
    let pd = MTLRenderPipelineDescriptor()
    pd.vertexFunction = library.makeFunction(name: "vmain")
    pd.fragmentFunction = library.makeFunction(name: id)
    pd.colorAttachments[0].pixelFormat = .bgra8Unorm
    let ps = try! device.makeRenderPipelineState(descriptor: pd)
    for t in times {
        let td = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .bgra8Unorm, width: W, height: H, mipmapped: false)
        td.usage = [.renderTarget, .shaderRead]; td.storageMode = .shared
        let target = device.makeTexture(descriptor: td)!
        let rp = MTLRenderPassDescriptor()
        rp.colorAttachments[0].texture = target
        rp.colorAttachments[0].loadAction = .clear
        rp.colorAttachments[0].clearColor = MTLClearColor(red: 0, green: 0, blue: 0, alpha: 0)
        rp.colorAttachments[0].storeAction = .store
        let cb = queue.makeCommandBuffer()!
        let e = cb.makeRenderCommandEncoder(descriptor: rp)!
        e.setRenderPipelineState(ps)
        var u = U(size: [Float(W), Float(H)], time: t, strength: min(1, 0.6 + t / 50), fade: 1, kind: 0, percent: 80, live: backdrop == nil ? 0 : 1, cursor: [180, 390])
        e.setFragmentBytes(&u, length: MemoryLayout<U>.stride, index: 0)
        for i in 0..<2 { e.setFragmentTexture(i < textures.count ? textures[i] : blank, index: i) }
        e.setFragmentTexture(screen, index: 2)
        e.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 3)
        e.endEncoding(); cb.commit(); cb.waitUntilCompleted()
        var px = [UInt8](repeating: 0, count: W * H * 4)
        target.getBytes(&px, bytesPerRow: W * 4, from: MTLRegionMake2D(0, 0, W, H), mipmapLevel: 0)
        // Same as the web page: premultiplied colour composited over the (0,0,0,0.75) dim the shader adds.
        let ctx = CGContext(data: &px, width: W, height: H, bitsPerComponent: 8, bytesPerRow: W * 4, space: CGColorSpaceCreateDeviceRGB(),
                            bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue)!
        var picture = ctx.makeImage()!
        if let backdrop {
            let all = CGRect(x: 0, y: 0, width: W, height: H)
            let over = CGContext(data: nil, width: W, height: H, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(),
                                 bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
            over.draw(backdrop, in: all); over.draw(picture, in: all)
            picture = over.makeImage()!
        }
        let rep = NSBitmapImageRep(cgImage: picture)
        try! rep.representation(using: .png, properties: [:])!.write(to: outDir.appendingPathComponent("\(id)-\(t == t.rounded() ? String(Int(t)) : String(t)).png"))
    }
}
print("rendered into \(outDir.path)")
