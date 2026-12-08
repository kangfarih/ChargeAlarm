import AppKit

/// Alarm sounds made in code, to go with the screen effects.
enum Synth {
    static let names = ["Siren", "Geiger counter"]
    private static let rate = 22_050

    static func sound(named name: String) -> NSSound? {
        let samples: [Double]
        switch name {
        case "Siren":
            var phase = 0.0
            samples = (0..<rate * 14 / 5).map { i in
                let t = Double(i) / Double(rate)
                phase += 2 * .pi * (750 - 300 * cos(2 * .pi * 0.8 * t)) / Double(rate)
                return 0.6 * sin(phase)
            }
        case "Geiger counter":
            var click = 0.0
            samples = (0..<rate * 14 / 5).map { _ in
                if Int.random(in: 0..<rate) < 18 { click = 0.9 }
                click *= 0.93
                return click * Double.random(in: -1...1)
            }
        default:
            return nil
        }
        return NSSound(data: wav(samples))
    }

    /// 16-bit mono WAV file.
    private static func wav(_ samples: [Double]) -> Data {
        var data = Data()
        func put<T: FixedWidthInteger>(_ value: T) {
            withUnsafeBytes(of: value.littleEndian) { data.append(contentsOf: $0) }
        }
        data.append(contentsOf: Array("RIFF".utf8))
        put(UInt32(36 + samples.count * 2))
        data.append(contentsOf: Array("WAVEfmt ".utf8))
        put(UInt32(16)); put(UInt16(1)); put(UInt16(1))
        put(UInt32(rate)); put(UInt32(rate * 2)); put(UInt16(2)); put(UInt16(16))
        data.append(contentsOf: Array("data".utf8))
        put(UInt32(samples.count * 2))
        for sample in samples { put(Int16(max(-1, min(1, sample)) * 32_000)) }
        return data
    }
}
