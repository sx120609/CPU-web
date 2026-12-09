import AppKit
import Foundation
import WebKit

/// Exercises the production loader in real WebKit, including a cold document
/// and a bridge that is installed after the native timetable starts loading.
@main
struct NativeScheduleBridgeChecks {
    @MainActor
    static func main() async throws {
        _ = NSApplication.shared
        let webView = WKWebView(frame: .zero)
        let loader = NativeScheduleWebViewLoader(webView: webView)
        let task = Task { @MainActor in
            try await loader.load(NativeScheduleRequest(semester: "fall", week: "3", force: true, background: true))
        }
        try await Task.sleep(for: .milliseconds(200))
        webView.loadHTMLString("""
        <html><head><script>
        setTimeout(() => {
          window.CPUTimeNativeScheduleFetch = async (semester, week, force, background) => ({
            version: 1, source: 'jwxt', auth: {authenticated: true},
            data: {currentSemester: semester, currentWeek: week,
              cells: [{day: 1, bigSlot: 1, courses: [{name: '药理学'}]}]}
          });
        }, 300);
        </script></head><body>Timetable bridge startup check</body></html>
        """, baseURL: URL(string: "https://cputime.cn/"))
        let result = try await task.value
        precondition(result.error == nil && result.data?.currentSemester == "fall",
                     "A cold-start read must wait for the actual timetable bridge instead of reporting bridge-unavailable")
        precondition(result.data?.currentWeek == "3" && result.data?.cells.first?.courses.first?.name == "药理学",
                     "The first request succeeds without the user pressing Retry")

        let flags = try await webView.callAsyncJavaScript("""
        const original = window.CPUTimeNativeScheduleFetch;
        window.CPUTimeNativeScheduleFetch = async (...args) => {
          window.lastScheduleArguments = args;
          return original(...args);
        };
        return true;
        """, arguments: [:], in: nil, contentWorld: .page)
        precondition(flags as? Bool == true)
        _ = try await loader.load(NativeScheduleRequest(semester: "fall", week: "4", force: true, background: true))
        let arguments = try await webView.callAsyncJavaScript("return window.lastScheduleArguments;",
            arguments: [:], in: nil, contentWorld: .page) as? [Any]
        precondition(arguments?[0] as? String == "fall" && arguments?[1] as? String == "4"
                     && arguments?[2] as? Bool == true && arguments?[3] as? Bool == true,
                     "Waiting must preserve the requested selection and background/force flags")

        // A working bridge's failure is an answer, not another startup wait.
        _ = try await webView.callAsyncJavaScript("""
        window.scheduleCalls = 0;
        window.CPUTimeNativeScheduleFetch = async () => {
          window.scheduleCalls++;
          return {version: 1, auth: {authenticated: true}, error: '教务服务暂时不可用'};
        };
        return true;
        """, arguments: [:], in: nil, contentWorld: .page)
        let failed = try await loader.load(NativeScheduleRequest(force: true))
        precondition(failed.error == "教务服务暂时不可用")
        let calls = try await webView.callAsyncJavaScript("return window.scheduleCalls;",
            arguments: [:], in: nil, contentWorld: .page) as? Int
        precondition(calls == 1, "A real service failure must never be replayed by the startup wait")

        _ = try await webView.callAsyncJavaScript("delete window.CPUTimeNativeScheduleFetch; return true;",
            arguments: [:], in: nil, contentWorld: .page)
        let cancelled = Task { @MainActor in try await loader.load(NativeScheduleRequest()) }
        try await Task.sleep(for: .milliseconds(200))
        cancelled.cancel()
        do {
            _ = try await cancelled.value
            preconditionFailure("A superseded startup wait must observe cancellation")
        } catch is CancellationError {}

        // The first page can be replaced while a JavaScript promise is still
        // running (for example /home redirecting to the login route).
        _ = try await webView.callAsyncJavaScript("""
        window.CPUTimeNativeScheduleFetch = () => new Promise(() => {});
        return true;
        """, arguments: [:], in: nil, contentWorld: .page)
        let navigating = Task { @MainActor in try await loader.load(NativeScheduleRequest()) }
        try await Task.sleep(for: .milliseconds(200))
        webView.loadHTMLString("""
        <html><script>
        window.CPUTimeNativeScheduleFetch = async () => ({version: 1, source: 'jwxt',
          auth: {authenticated: true}, data: {currentSemester: 'after-navigation', currentWeek: '1', cells: []}});
        </script></html>
        """, baseURL: URL(string: "https://cputime.cn/"))
        let afterNavigation = try await navigating.value
        precondition(afterNavigation.data?.currentSemester == "after-navigation",
                     "A replaced document must be asked again instead of surfacing its invalidated JavaScript call")

        _ = try await webView.callAsyncJavaScript("delete window.CPUTimeNativeScheduleFetch; return true;",
            arguments: [:], in: nil, contentWorld: .page)
        let started = ProcessInfo.processInfo.systemUptime
        do {
            _ = try await loader.load(NativeScheduleRequest())
            preconditionFailure("A permanently absent bridge must time out")
        } catch NativeScheduleStoreError.bridgeUnavailable {}
        let elapsed = ProcessInfo.processInfo.systemUptime - started
        precondition(elapsed >= 12 && elapsed < 15, "Startup readiness waiting must be bounded")
        print("Native WebKit bridge checks passed")
    }
}
