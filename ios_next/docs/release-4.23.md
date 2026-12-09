# iOS 4.23 (88)

Fixes the cold-start alert “课表未能更新 / 暂时无法读取网页课表” that went away after pressing Retry. The native change check can run after archive restoration but before the shared WKWebView has a document or a timetable bridge. This failure happens before any deployed Web bridge can answer, so the installed native loader requires an update.

The production loader waits for the actual fetch method for up to 12 seconds, with cancellation between attempts. If navigation invalidates an outstanding JavaScript call, it asks the new document again. A working bridge's data, authorization failure or service error is returned without replay. If the page is still starting after the wait, an automatic check keeps the existing verified timetable and its successful update time; the bridge-ready callback can revalidate afterwards. Manual refresh still reports a permanently missing bridge.

Regression checks use the real production loader in WKWebView: cold blank document, delayed bridge, selection and flags, a real service error without replay, cancellation, navigation invalidating a pending promise, and a bounded missing-bridge timeout. Store checks also cover an automatic startup timeout with a timetable already visible, a manual retry, and subsequent recovery. The original cold-document check failed before the fix with the same `bridge-unavailable` result.

Release status: preparing the archive and App Store submission. No new iOS version is live yet.
