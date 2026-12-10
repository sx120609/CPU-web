import Foundation

/// 在 App 中打开: a site page shared out of the app and opened in a browser
/// offers a button that launches `cputime-next://open?path=/forum/topic/1`
/// (built by `web/src/utils/openInApp.ts`). The app opens the same page with
/// its own signed-in session. Only site paths are accepted; the login and
/// register pages and the API never open from a link.
enum NativeAppLink {
    static func path(from url: URL) -> String? {
        guard url.scheme == "cputime-next", url.host == "open" else { return nil }
        let value = URLComponents(url: url, resolvingAgainstBaseURL: false)?
            .queryItems?.first(where: { $0.name == "path" })?.value
        guard let path = value?.trimmingCharacters(in: .whitespacesAndNewlines),
              path.count <= 1024,
              !path.contains("\\"),
              !path.unicodeScalars.contains(where: { $0.value < 0x20 || $0.value == 0x7f }),
              IOSNextWebConfiguration.routeURL(path) != nil else { return nil }
        let pathname = path.split(whereSeparator: { $0 == "?" || $0 == "#" }).first.map(String.init) ?? path
        // Login, register and the API.
        return ShellTab.isAuthPath(pathname) ? nil : path
    }
}
