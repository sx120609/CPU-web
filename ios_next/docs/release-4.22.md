# iOS 4.22 release

4.21 is on sale (iTunes lookup, 2026-12-08), so its train is closed and this release is 4.22.

## Build 86 (not uploaded)

Archived on 2026-12-08 from `9e775685`. It was never uploaded: the six timetable styles were brought in line afterwards and the build number moved on. The archive `CpuTime-4.22-86.xcarchive` is of no further use.

## Build 87

Archived on 2026-12-08 with Xcode 27.1 from `0184401f`; the app, the widgets and the watch app carry 4.22 (87). `check-legacy-linkage.py` passed on the archived app (63 app and 7 widget ActivityKit imports are weak). The archive is `~/Library/Developer/Xcode/Archives/2026-12-08/CpuTime-4.22-87.xcarchive`.

The command-line upload failed again with 「App Store Connect access for “34T668D87P” is required」. Organizer's first attempt answered 「No Accounts」: nobody was signed in under Xcode → Settings → Apple Accounts. After the user signed in there the upload went through on its first attempt: 「CpuTime 4.22 (87) uploaded」.

Since 4.21 (85) it carries:
- The timetable, 日程, alarms, widgets and the watch brought in line with NapTable (`543c7b9c`): month pager and whole-day sheet, the week filling the screen, redesigned long-press menu, quick look and course editor; 日程 drawn in the timetable with a count on the class it falls in; 「没课」 alarm, 节假日响铃, snooze and a countdown activity; custom theme colour, separate light and dark backgrounds and their strength, the view the timetable opens in; share image, import and 找共同空闲; the other person's name on the island; a new watch app and complications with 调休, 放假 and course colours; Spotlight by weekday and three new Shortcuts actions.
- The six timetable styles (`0184401f`): 简约 and 格子 on NapTable's current tokens; 表格, 素笺 and 站牌 on its last version of them (NapTable has since dropped the three; we keep all six), with their own surface for the 日程 card, the month's day list, the whole-day sheet, empty days and overlay tiles. Ours rather than NapTable's: solid day panels over a photo in those three styles, the board's class in session lit in the board's ink in the week as on the day board, its period label clear of the 日程 count, a thinner now-line band. Widgets, the Live Activity and the watch follow the style's ink and font; the watch snapshot carries the style.
- The web fix for 拾间AI flying off when the keyboard opens in the app's web view (`8475c26a`) is the server's and is already deployed.

Behaviour that changed: new alarm users get the 「没课」 alarm and 节假日响铃 on by default (existing alarm users are untouched); the alarm permission is asked for from the alarm page, not at launch; 「上课时收起」 reserves one Live Activity per period; the existing Shortcuts actions fail when there is no timetable instead of answering empty; complications say 放假 outside term; overdue homework stays in the app's 待办 (the web drops it); the now-line of 表格/素笺/站牌 crosses the whole week; the day strip is 54pt tall in every style.

The HarmonyOS card keeps its six fixed 多彩 colours and its surface, so its 多彩 theme no longer matches the iOS widgets course for course (`285b7069` changed the cross-platform test to say so).

## Checking

Debug and Release builds of the app, the watch app build, the check scripts under `ios_next/scripts`, `node --test ios_next/tests/*.mjs` (113), `swift test --package-path ios_next` (62) and the HarmonyOS, Android and NEXT token tests. Simulator screenshots of the week, day and month views in all six styles (dark, over a photo background), of the course editor, quick look and 更多, and of the watch app at 40mm and 46mm with sample data.

Not exercised: this archive on a device; alarms (snooze, countdown activity, sound); Live Activities against real APNs, per-period reservations and the dismissal prompt; widgets on a real home screen in each style; phone-to-watch sync with a real pair (the file transfer above 48 KB, appearance and style sync); Smart Stack relevance; Spotlight and Shortcuts; 素笺 and 站牌 on the Live Activity and the watch beyond their fonts and tints (the watch's colours do not follow those two styles).

Not ported: gaps that need the server (changes on 调休 make-up days, clearing a room, the remote-start date check), the UICollectionView day pager, the header in the system navigation bar, one's own countdown joining another person's Live Activity, and the ten late findings.

## App Store

Submitted for review on 2026-12-08, 17:23: version 4.22 with build 87, automatic release, export compliance 「不属于上述的任意一种算法」, 「此版本的新增内容」 from the 4.22 entry of `server/src/releases/changelog.json` (eight lines, each led by 「· 」), and the first line of the review notes rewritten for this release; the rest of the notes, the review account and the store page are 4.21's. App Store Connect shows 「4.22 正在等待审核」.

Before that, the + beside 「iOS App」 answered with a dialog titled 「协议更新」 that had no text and only a 「好」 button, although the Program License Agreement, the Apple Developer Agreement and both 商务 agreements were all in effect and no page offered anything to accept. Signing out of App Store Connect and back in cleared it; no agreement was shown.

Notices on the version page, none of them blocking this submission: the age rating question 「位置共享和约会」 needs an answer by 2027-01-15 (App 信息); distribution in mainland China needs the 安全评估 record and report, and the AIGC 服务声明 and 备案 details, by 2027-01-31 (App 合规).
