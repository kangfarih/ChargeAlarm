import Charts
import Foundation
import SwiftUI

struct HealthSample: Codable, Identifiable, Equatable {
    let day: String          // yyyy-MM-dd, one sample per day
    let date: Date
    let capacity: Int?       // macOS "Maximum Capacity"; not reported on every Mac
    let cycles: Int?
    let condition: String?

    var id: String { day }
}

/// Records battery health once a day and keeps it in a local JSON file.
final class History: ObservableObject {
    @Published private(set) var samples: [HealthSample] = []
    @Published private(set) var problem: String?

    private var reading = false
    private var lastAttempt = Date.distantPast
    private var writable = true

    private let file: URL = {
        let support = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        return support.appendingPathComponent(Bundle.main.bundleIdentifier ?? "local.chargealarm")
            .appendingPathComponent("history.json")
    }()

    init() {
        guard FileManager.default.fileExists(atPath: file.path) else { return }
        do {
            samples = try JSONDecoder().decode([HealthSample].self, from: Data(contentsOf: file))
        } catch {
            // Never overwrite a file that could not be read.
            writable = false
            problem = "The history file could not be read, so nothing new will be saved."
        }
    }

    private static func dayString(_ date: Date) -> String {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.dateFormat = "yyyy-MM-dd"
        return formatter.string(from: date)
    }

    /// One line for the menu: the latest recorded health reading.
    var summary: String {
        guard let latest = samples.last else { return "Health: not recorded yet" }
        var parts: [String] = []
        if let capacity = latest.capacity { parts.append("\(capacity)% maximum capacity") }
        if let cycles = latest.cycles { parts.append("\(cycles) cycles") }
        if let condition = latest.condition { parts.append(condition) }
        return "Health: " + parts.joined(separator: " · ")
    }

    var summaryDetail: String? {
        samples.last.map { "Read \($0.date.formatted(date: .abbreviated, time: .shortened))" }
    }

    /// Cheap to call often: it reads only when today has no sample yet, at most once an hour.
    func recordIfNeeded() {
        let today = History.dayString(Date())
        guard writable, !reading, !samples.contains(where: { $0.day == today }),
              Date().timeIntervalSince(lastAttempt) > 3600 else { return }
        reading = true
        lastAttempt = Date()
        DispatchQueue.global(qos: .utility).async {
            let sample = History.readHealth()
            DispatchQueue.main.async {
                self.reading = false
                if let sample { self.add(sample) }
                else { self.problem = "macOS did not return battery health. Trying again later." }
            }
        }
    }

    private static func readHealth() -> HealthSample? {
        let process = Process()
        process.executableURL = URL(fileURLWithPath: "/usr/sbin/system_profiler")
        process.arguments = ["SPPowerDataType", "-json"]
        let pipe = Pipe()
        process.standardOutput = pipe
        do { try process.run() } catch { return nil }
        let data = pipe.fileHandleForReading.readDataToEndOfFile()
        process.waitUntilExit()

        guard let root = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let items = root["SPPowerDataType"] as? [[String: Any]],
              let health = items.compactMap({ $0["sppower_battery_health_info"] as? [String: Any] }).first
        else { return nil }

        let capacity = (health["sppower_battery_health_maximum_capacity"] as? String)
            .flatMap { Int($0.replacingOccurrences(of: "%", with: "")) }
        let cycles = health["sppower_battery_cycle_count"] as? Int
        guard capacity != nil || cycles != nil else { return nil }

        let now = Date()
        return HealthSample(day: dayString(now), date: now, capacity: capacity, cycles: cycles,
                            condition: health["sppower_battery_health"] as? String)
    }

    private func add(_ sample: HealthSample) {
        samples.append(sample)
        do {
            try FileManager.default.createDirectory(at: file.deletingLastPathComponent(),
                                                    withIntermediateDirectories: true)
            try JSONEncoder().encode(samples).write(to: file, options: .atomic)
            problem = nil
        } catch {
            problem = "History could not be saved: \(error.localizedDescription)"
        }
    }
}

struct HistoryView: View {
    @ObservedObject var history: History

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                if let problem = history.problem {
                    Text(problem).foregroundColor(.red)
                }
                if let latest = history.samples.last, let first = history.samples.first {
                    HStack(alignment: .top, spacing: 24) {
                        figure("Maximum capacity", latest.capacity.map { "\($0)%" } ?? "Not reported")
                        figure("Cycle count", latest.cycles.map(String.init) ?? "Not reported")
                        figure("Days recorded", "\(history.samples.count)")
                    }
                    Text("Recording since \(first.date.formatted(date: .abbreviated, time: .omitted)). "
                         + "Last reading \(latest.date.formatted(date: .abbreviated, time: .shortened)).")
                        .font(.caption).foregroundColor(.secondary)
                    chart("Maximum capacity (%)", color: .blue) { $0.capacity }
                    chart("Cycle count", color: .green) { $0.cycles }
                    Text("One reading a day while ChargeAlarm is running. Capacity changes slowly and small "
                         + "ups and downs can happen, so look at the trend over months.")
                        .font(.caption).foregroundColor(.secondary)
                } else {
                    Text("No readings yet. The first one is saved shortly after the app starts.")
                        .foregroundColor(.secondary)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(16)
        }
        .onAppear { history.recordIfNeeded() }
    }

    private func figure(_ label: String, _ value: String) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(label).font(.caption).foregroundColor(.secondary)
            Text(value).font(.title2)
        }
    }

    @ViewBuilder
    private func chart(_ title: String, color: Color, value: @escaping (HealthSample) -> Int?) -> some View {
        let points = history.samples.filter { value($0) != nil }
        if !points.isEmpty {
            let values = points.compactMap(value)
            let low = max(0, values.min()! - 5)
            let high = values.max()! + 5
            // Show at least a week, so the axis has dates even with a single reading.
            let calendar = Calendar.current
            let end = calendar.date(byAdding: .day, value: 1,
                                    to: calendar.startOfDay(for: points.last!.date))!
            let weekBefore = calendar.date(byAdding: .day, value: -7, to: end)!
            let start = min(weekBefore, calendar.startOfDay(for: points.first!.date))
            Text(title).font(.headline)
            Chart(points) { sample in
                LineMark(x: .value("Date", sample.date, unit: .day),
                         y: .value(title, value(sample) ?? 0))
                    .foregroundStyle(color)
                PointMark(x: .value("Date", sample.date, unit: .day),
                          y: .value(title, value(sample) ?? 0))
                    .foregroundStyle(color)
                    .symbolSize(points.count > 60 ? 4 : 30)
            }
            .chartXScale(domain: start...end)
            .chartYScale(domain: low...high)
            .frame(height: 140)
        }
    }
}
