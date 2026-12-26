import AppKit
import Foundation
import IOKit
import IOKit.ps

private final class NoRedirect: NSObject, URLSessionTaskDelegate, @unchecked Sendable {
    func urlSession(
        _ session: URLSession,
        task: URLSessionTask,
        willPerformHTTPRedirection response: HTTPURLResponse,
        newRequest request: URLRequest,
        completionHandler: @escaping (URLRequest?) -> Void
    ) {
        completionHandler(nil)
    }
}

private func lidIsOpen() -> Bool {
    let service = IOServiceGetMatchingService(
        kIOMainPortDefault, IOServiceMatching("IOPMrootDomain")
    )
    guard service != 0 else { return false }
    defer { IOObjectRelease(service) }
    let closed = IORegistryEntryCreateCFProperty(
        service, "AppleClamshellState" as CFString, kCFAllocatorDefault, 0
    )?.takeRetainedValue() as? Bool
    return closed == false
}

private func onAC() -> Bool {
    guard let snapshot = IOPSCopyPowerSourcesInfo()?.takeRetainedValue(),
          let source = IOPSGetProvidingPowerSourceType(snapshot)?.takeUnretainedValue()
    else { return false }
    return source as String == kIOPSACPowerValue
}

@MainActor
private final class PowerMonitor {
    let endpoint: URL
    let token: String
    let session: URLSession
    var sleeping = false
    var available = false
    var sent: Bool?
    var attempted: Bool?
    var lastAttempt: ContinuousClock.Instant?
    var sending = false

    init(endpoint: URL, token: String) {
        self.endpoint = endpoint
        self.token = token
        let configuration = URLSessionConfiguration.ephemeral
        configuration.timeoutIntervalForRequest = 3
        configuration.timeoutIntervalForResource = 4
        configuration.httpCookieStorage = nil
        session = URLSession(configuration: configuration, delegate: NoRedirect(), delegateQueue: nil)
    }

    func refresh() {
        let thermal = ProcessInfo.processInfo.thermalState
        available = !sleeping && onAC() && lidIsOpen()
            && thermal != .serious && thermal != .critical
        reportIfNeeded()
    }

    private func reportIfNeeded() {
        guard !sending else { return }
        if sent == false && !available { return }
        if attempted == available, let lastAttempt,
           lastAttempt.duration(to: .now) < .seconds(sent == available ? 15 : 10) {
            return
        }
        let report = available
        var request = URLRequest(url: endpoint)
        request.httpMethod = "POST"
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = Data((report ? #"{"available":true}"# : #"{"available":false}"#).utf8)
        sending = true
        attempted = report
        lastAttempt = .now
        Task {
            let result = try? await session.data(for: request)
            let response = result?.1 as? HTTPURLResponse
            sending = false
            if response?.statusCode == 204 {
                sent = report
            } else {
                sent = nil
            }
            if report != available { reportIfNeeded() }
        }
    }
}

@main
struct PowerHelper {
    @MainActor
    static func main() {
        guard CommandLine.arguments.count == 2,
              let settings = try? String(contentsOfFile: CommandLine.arguments[1], encoding: .utf8)
        else { exit(1) }
        let lines = settings.split(separator: "\n")
        guard lines.count == 2,
              var address = URLComponents(string: String(lines[0])),
              address.scheme == "https",
              address.host != nil,
              address.user == nil,
              address.password == nil,
              address.query == nil,
              address.fragment == nil,
              address.path == "" || address.path == "/"
        else { exit(1) }
        address.path = "/api/worker-power"
        guard let endpoint = address.url else { exit(1) }
        let monitor = PowerMonitor(endpoint: endpoint, token: String(lines[1]))
        let center = NSWorkspace.shared.notificationCenter
        let sleep = center.addObserver(forName: NSWorkspace.willSleepNotification, object: nil, queue: .main) { _ in
            MainActor.assumeIsolated {
                monitor.sleeping = true
                monitor.refresh()
            }
        }
        let wake = center.addObserver(forName: NSWorkspace.didWakeNotification, object: nil, queue: .main) { _ in
            MainActor.assumeIsolated {
                monitor.sleeping = false
                monitor.refresh()
            }
        }
        let timer = Timer.scheduledTimer(withTimeInterval: 2, repeats: true) { _ in
            MainActor.assumeIsolated { monitor.refresh() }
        }
        monitor.refresh()
        withExtendedLifetime((sleep, wake, timer)) { RunLoop.main.run() }
    }
}
