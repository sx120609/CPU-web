# iOS 4.23 (88)

Fixes the cold-start alert “课表未能更新 / 暂时无法读取网页课表” that went away after pressing Retry. The native change check can run after archive restoration but before the shared WKWebView has a document or a timetable bridge. This failure happens before any deployed Web bridge can answer, so the installed native loader requires an update.

The production loader waits for the actual fetch method for up to 12 seconds, with cancellation between attempts. If navigation invalidates an outstanding JavaScript call, it asks the new document again. A working bridge's data, authorization failure or service error is returned without replay. If the page is still starting after the wait, an automatic check keeps the existing verified timetable and its successful update time; the bridge-ready callback can revalidate afterwards. Manual refresh still reports a permanently missing bridge.

Regression checks use the real production loader in WKWebView: cold blank document, delayed bridge, selection and flags, a real service error without replay, cancellation, navigation invalidating a pending promise, and a bounded missing-bridge timeout. Store checks also cover an automatic startup timeout with a timetable already visible, a manual retry, and subsequent recovery. The original cold-document check failed before the fix with the same `bridge-unavailable` result.

Archived from `50b801fa394183d9e967fe67433410b5ad2b7234` with Xcode 27.2. All four bundles are 4.23 (88); strict recursive signature verification and the legacy ActivityKit weak-link check passed. iOS Node checks passed 118/118, Swift package tests 62/62, and the timetable store checks passed. The archive is `~/Library/Developer/Xcode/Archives/2026-12-09/CpuTime-4.23-88.xcarchive`.

Uploaded with `xcodebuild -exportArchive` and processed successfully. Submitted for App Store review on 2026-12-09 at 21:13 (Asia/Shanghai), with build `81db2074-2e36-4c99-a236-4bf6fd1babec`. The review record confirms **Waiting for review**: [submission e9ea3cbf-8502-46b3-9909-cb191f3f9692](https://appstoreconnect.apple.com/apps/6811073406/distribution/reviewsubmissions/details/e9ea3cbf-8502-46b3-9909-cb191f3f9692).

Release is automatic after approval, immediately to all users, with existing ratings preserved. The change notes describe the launch error and automatic bridge recovery; the first review-note line describes this fix, with the existing review account and store assets retained. Export compliance follows the previous build's “不属于上述的任意一种算法” classification.

Apple has not approved or released this version yet. The installed 4.22 loader remains affected until the user updates; the Web-only patch cannot intercept a request made before the page exists. Regression coverage used real desktop WKWebView with the production loader, not a physical iPhone.
