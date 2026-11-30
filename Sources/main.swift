import AppKit

// `ChargeAlarm --status` prints what the app reads from the battery, then exits.
if CommandLine.arguments.contains("--status") {
    if let b = Battery.read() {
        print("percent=\(b.percent) pluggedIn=\(b.pluggedIn)")
        exit(0)
    }
    print("no battery found")
    exit(1)
}

// Only one copy at a time.
if let id = Bundle.main.bundleIdentifier,
   NSRunningApplication.runningApplications(withBundleIdentifier: id)
       .contains(where: { $0 != NSRunningApplication.current }) {
    exit(0)
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.accessory)
app.run()
