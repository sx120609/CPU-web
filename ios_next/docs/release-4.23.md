# iOS 4.23 (88)

Fixes the cold-start alert “课表未能更新 / 暂时无法读取网页课表” that went away after pressing Retry. The native change check can run after archive restoration but before the shared WKWebView has a document or a timetable bridge. This failure happens before any deployed Web bridge can answer, so the installed native loader requires an update.

The production loader waits for the actual fetch method for up to 12 seconds, with cancellation between attempts. If navigation invalidates an outstanding JavaScript call, it asks the new document again. A working bridge's data, authorization failure or service error is returned without replay. If the page is still starting after the wait, an automatic check keeps the existing verified timetable and its successful update time; the bridge-ready callback can revalidate afterwards. Manual refresh still reports a permanently missing bridge.

Regression checks use the real production loader in WKWebView: cold blank document, delayed bridge, selection and flags, a real service error without replay, cancellation, navigation invalidating a pending promise, and a bounded missing-bridge timeout. Store checks also cover an automatic startup timeout with a timetable already visible, a manual retry, and subsequent recovery. The original cold-document check failed before the fix with the same `bridge-unavailable` result.

Archived from `50b801fa394183d9e967fe67433410b5ad2b7234` with Xcode 27.2. All four bundles are 4.23 (88); strict recursive signature verification and the legacy ActivityKit weak-link check passed. iOS Node checks passed 118/118, Swift package tests 62/62, and the timetable store checks passed. The archive is `~/Library/Developer/Xcode/Archives/2026-12-09/CpuTime-4.23-88.xcarchive`.

Uploaded with `xcodebuild -exportArchive` and processed successfully. Submitted for App Store review on 2026-12-09 at 21:13 (Asia/Shanghai), with build `81db2074-2e36-4c99-a236-4bf6fd1babec`. The review record confirms **Waiting for review**: [submission e9ea3cbf-8502-46b3-9909-cb191f3f9692](https://appstoreconnect.apple.com/apps/6811073406/distribution/reviewsubmissions/details/e9ea3cbf-8502-46b3-9909-cb191f3f9692).

Release is automatic after approval, immediately to all users, with existing ratings preserved. The change notes describe the launch error and automatic bridge recovery; the first review-note line describes this fix, with the existing review account and store assets retained. Export compliance follows the previous build's “不属于上述的任意一种算法” classification.

Apple has not approved or released this version yet. The installed 4.22 loader remains affected until the user updates; the Web-only patch cannot intercept a request made before the page exists. Regression coverage used real desktop WKWebView with the production loader, not a physical iPhone.

## Build 89: a smoother timetable

Replaces 88 in review, adding a pass on the timetable's lag. Profiled on the iPad Pro 13-inch simulator with a real signed-in timetable while paging weeks back and forth: main-thread work fell from about 3.2 s to about 2.5 s over eight page turns, and the per-turn store reload (`commitWeekSelection`, about 800 ms across them) disappeared.

- The store writes a published value only when it changes. Every write redrew the whole timetable, and on iOS 26 each write inside the load task flushed a redraw of its own; a cached week used to cause several.
- While weeks are paged, the Watch, the Live Activity and the widgets get the last week's snapshot 0.7 s after paging stops, and an identical snapshot is not sent again. Signing out still clears them at once.
- `todayDate` kept a new `DateFormatter` per call (hundreds per redraw); it is kept for the minute. Course week text is parsed once per distinct text with one compiled expression. Each day's laid-out courses are kept until the store's `layoutRevision` moves (timetable, calendar, term, periods, single-meeting changes or 优先显示).
- The month pager keeps its pages' heights while a page moves instead of measuring three month grids on every frame, and measures afresh at rest.
- The Live Activity loop no longer rewrites unchanged state to UserDefaults every five seconds.

Checks: the timetable store checks, the iOS check scripts, `node --test ios_next/tests/*.mjs` (118), `swift test --package-path ios_next` (62), the server changelog test, and simulator passes of the week, day and month views. Not measured on a device.

Archived on 2026-12-09 from `e455effb` with Xcode 27.2 as `~/Library/Developer/Xcode/Archives/2026-12-09/CpuTime-4.23-89.xcarchive`. All four bundles are 4.23 (89); `codesign --verify --deep --strict` and `check-legacy-linkage.py` passed (63 app and 7 widget ActivityKit imports weak). The `Linux deployment artifact` workflow passed for `e455effb` with artifact `cpu-web-linux-e455effb79332f74ba0c2b135cdfc6fcfd78aabc`.

Uploaded with `xcodebuild -exportArchive` (build `45e2dce9-67d4-4b0f-beb3-ae67ffb4c7e8`, processed **VALID**). On 2026-12-09 around 22:15 (Asia/Shanghai) 4.23 was removed from review, build 88 replaced by 89, export compliance answered 「不属于上述的任意一种算法」, 「此版本的新增内容」 given the third line from `changelog.json`, the first review-note line rewritten for 89, and the version resubmitted. App Store Connect reports **WAITING_FOR_REVIEW** with build 89 and automatic release after approval.
