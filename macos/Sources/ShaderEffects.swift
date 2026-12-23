import AppKit
import MetalKit

/// GPU-drawn effects that use real (CC0) textures. Compiled when the app runs,
/// so no Xcode shader tools are needed and macOS 13 keeps working.
///
/// When Screen Recording is allowed, each shader also gets a live picture of the
/// screen (texture 2) and can blur, bend or tear it. Without it, they paint on top.
enum ShaderEffects {
    /// Effects drawn by a Metal function. The shader source is generated from effects/ (GeneratedEffects.swift).
    static let supported: Set<ScreenEffect> = Set(ScreenEffect.allCases.filter { $0.shaderName != nil })

    static let source = GeneratedShaders.source
}

// MARK: - Live screen picture

import ScreenCaptureKit

/// Streams one display (without ChargeAlarm's own windows) into a Metal texture.
final class ScreenFeed: NSObject, SCStreamOutput {
    private var stream: SCStream?
    private var cache: CVMetalTextureCache?
    private let lock = NSLock()
    private var latest: (MTLTexture, CVMetalTexture)?
    private let queue = DispatchQueue(label: "chargealarm.screenfeed")

    static var allowed: Bool { CGPreflightScreenCaptureAccess() }

    var texture: MTLTexture? { lock.lock(); defer { lock.unlock() }; return latest?.0 }

    init(device: MTLDevice, screen: NSScreen) {
        super.init()
        CVMetalTextureCacheCreate(nil, nil, device, nil, &cache)
        guard let id = screen.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? CGDirectDisplayID else { return }
        let scale = screen.backingScaleFactor, size = screen.frame.size
        SCShareableContent.getExcludingDesktopWindows(false, onScreenWindowsOnly: true) { [weak self] content, _ in
            guard let self, let content, let display = content.displays.first(where: { $0.displayID == id }) else { return }
            let me = content.applications.filter { $0.processID == ProcessInfo.processInfo.processIdentifier }
            let filter = SCContentFilter(display: display, excludingApplications: me, exceptingWindows: [])
            let config = SCStreamConfiguration()
            config.width = Int(size.width * scale)
            config.height = Int(size.height * scale)
            config.pixelFormat = kCVPixelFormatType_32BGRA
            config.minimumFrameInterval = CMTime(value: 1, timescale: 30)
            config.showsCursor = false
            config.queueDepth = 3
            let stream = SCStream(filter: filter, configuration: config, delegate: nil)
            do {
                try stream.addStreamOutput(self, type: .screen, sampleHandlerQueue: self.queue)
                stream.startCapture { error in if let error { NSLog("ChargeAlarm screen feed: \(error)") } }
                self.stream = stream
            } catch { NSLog("ChargeAlarm screen feed: \(error)") }
        }
    }

    func stream(_ stream: SCStream, didOutputSampleBuffer buffer: CMSampleBuffer, of type: SCStreamOutputType) {
        guard type == .screen, let cache, let pixels = CMSampleBufferGetImageBuffer(buffer) else { return }
        var cv: CVMetalTexture?
        CVMetalTextureCacheCreateTextureFromImage(nil, cache, pixels, nil, .bgra8Unorm,
                                                  CVPixelBufferGetWidth(pixels), CVPixelBufferGetHeight(pixels), 0, &cv)
        guard let cv, let tex = CVMetalTextureGetTexture(cv) else { return }
        lock.lock(); latest = (tex, cv); lock.unlock()
    }

    func stop() {
        stream?.stopCapture(completionHandler: nil)
        stream = nil
    }
}

/// A transparent Metal view that draws one shader effect.
final class ShaderEffectView: MTKView, MTKViewDelegate {
    private struct Uniforms { var size: SIMD2<Float>; var time, strength, fade, kind, percent, live: Float; var cursor: SIMD2<Float> }

    private static var library: MTLLibrary?
    private var pipeline: MTLRenderPipelineState?
    private var queue: MTLCommandQueue?
    private var textures: [MTLTexture] = []
    private var blank: MTLTexture?
    private var feed: ScreenFeed?
    private let effect: ScreenEffect
    private let kind: AlertKind
    private let percent: Int
    private let started: Date
    var endedAt: Date?

    init?(effect: ScreenEffect, kind: AlertKind, percent: Int, started: Date, screen: NSScreen, live: Bool) {
        guard ShaderEffects.supported.contains(effect),
              let device = MTLCreateSystemDefaultDevice() else { return nil }
        self.effect = effect
        self.kind = kind
        self.percent = percent
        self.started = started
        super.init(frame: .zero, device: device)
        do {
            if Self.library == nil { Self.library = try device.makeLibrary(source: ShaderEffects.source, options: nil) }
            guard let name = effect.shaderName else { return nil }
            let d = MTLRenderPipelineDescriptor()
            d.vertexFunction = Self.library?.makeFunction(name: "vmain")
            d.fragmentFunction = Self.library?.makeFunction(name: name)
            d.colorAttachments[0].pixelFormat = .bgra8Unorm
            pipeline = try device.makeRenderPipelineState(descriptor: d)
            let loader = MTKTextureLoader(device: device)
            let files = effect.textureFiles
            textures = try files.map { file in
                guard let url = Bundle.main.urls(forResourcesWithExtension: nil, subdirectory: nil)?
                    .first(where: { $0.deletingPathExtension().lastPathComponent == file })
                else { throw CocoaError(.fileNoSuchFile) }
                return try loader.newTexture(URL: url, options: [.SRGB: false])
            }
        } catch {
            NSLog("ChargeAlarm shader effect unavailable: \(error)")
            return nil
        }
        let td = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .bgra8Unorm, width: 1, height: 1, mipmapped: false)
        blank = device.makeTexture(descriptor: td)
        // Lights out never needs the screen; everything else can use it when allowed.
        if live, effect != .lightsOut, ScreenFeed.allowed { feed = ScreenFeed(device: device, screen: screen) }
        queue = device.makeCommandQueue()
        colorPixelFormat = .bgra8Unorm
        clearColor = MTLClearColor(red: 0, green: 0, blue: 0, alpha: 0)
        layer?.isOpaque = false
        preferredFramesPerSecond = 30
        delegate = self
    }

    required init(coder: NSCoder) { fatalError() }

    deinit { feed?.stop() }

    func stopFeed() { feed?.stop() }

    override func hitTest(_ point: NSPoint) -> NSView? { nil }

    /// Mouse position in drawable pixels, top-left origin.
    private func cursorPoint() -> SIMD2<Float> {
        guard let window else { return SIMD2(Float(drawableSize.width) / 2, Float(drawableSize.height) / 2) }
        let m = NSEvent.mouseLocation, f = window.frame
        let sx = drawableSize.width / max(1, f.width), sy = drawableSize.height / max(1, f.height)
        return SIMD2(Float((m.x - f.minX) * sx), Float((f.maxY - m.y) * sy))
    }

    func mtkView(_ view: MTKView, drawableSizeWillChange size: CGSize) {}

    func draw(in view: MTKView) {
        guard let pipeline, let queue, let pass = currentRenderPassDescriptor, let drawable = currentDrawable,
              let buffer = queue.makeCommandBuffer(),
              let encoder = buffer.makeRenderCommandEncoder(descriptor: pass) else { return }
        let still = NSWorkspace.shared.accessibilityDisplayShouldReduceMotion
        let time = still ? 10 : Date().timeIntervalSince(started)
        let fade = endedAt.map { max(0, 1 - Date().timeIntervalSince($0) / (effect == .water ? 1.1 : 0.4)) } ?? min(1, time / 0.5)
        let screenTexture = feed?.texture
        var u = Uniforms(size: SIMD2(Float(drawableSize.width), Float(drawableSize.height)),
                         time: Float(time), strength: Float(min(1, 0.6 + time / 50)), fade: Float(fade),
                         kind: kind == .full ? 0 : 1, percent: Float(percent),
                         live: screenTexture == nil ? 0 : 1, cursor: cursorPoint())
        encoder.setRenderPipelineState(pipeline)
        encoder.setFragmentBytes(&u, length: MemoryLayout<Uniforms>.stride, index: 0)
        for i in 0..<2 { encoder.setFragmentTexture(i < textures.count ? textures[i] : blank, index: i) }
        encoder.setFragmentTexture(screenTexture ?? blank, index: 2)
        encoder.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 3)
        encoder.endEncoding()
        buffer.present(drawable)
        buffer.commit()
    }
}
