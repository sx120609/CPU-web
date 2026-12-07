import Combine
import Foundation
import SwiftUI
import UIKit
import UniformTypeIdentifiers
#if canImport(AlarmKit)
import AlarmKit
import struct ActivityKit.AlertConfiguration
#endif

/// 上课闹钟 (NapTable's 作息响铃): a real alarm before the first class of a
/// morning, and one before the first class after the noon break, for the
/// next seven days. A day of the term without such a class rings at a set
/// time of day instead, and either case can be switched off by itself.
/// Days off, make-up days and single meetings moved or cancelled are
/// already in the dated timetable it reads, so the alarms follow them.
/// The next alarm of a kind can be skipped or moved for that one day, a ringing
/// one can be snoozed, and the seven days are topped up in the background.
/// The system is asked for permission only when the user switches an alarm on.
/// iOS 26 and later (AlarmKit); the page says so on an older system.
@MainActor
final class NativeRoutineAlarms: ObservableObject {
    static let shared = NativeRoutineAlarms()

    struct Planned: Identifiable, Equatable, Codable {
        let kind: String
        let date: String
        let fire: Date
        let title: String
        /// Which of its alarm's two cases it is: a day with a class in that half of the day, or without.
        var hasClass = true
        var id: String { "\(kind)@\(date)" }
    }

    /// 调整下一次: the alarm as planned and the time it rings at instead, on the same day.
    struct Adjustment: Equatable, Codable {
        let original: Planned
        let fire: Date
    }

    /// An alarm handed to the system: its AlarmKit id and what it was scheduled with.
    private struct Reservation: Codable {
        let id: UUID
        let item: Planned
        /// The 稍后再响 length it carries. Nil: scheduled before alarms could be snoozed.
        let snooze: Int?
        /// The ringtone it carries. Nil: the system's.
        var sound: RoutineAlarmSound? = nil
    }

    /// What the system says about setting alarms, also on a system without them.
    enum Permission {
        case notDetermined, denied, authorized
    }

    /// One alarm as the plan reads it. `lead`: minutes before the first class of its half
    /// of the day, on a day that has one. `freeTime`: the minute of the day it rings at on
    /// a day that has none. Nil: that case does not ring.
    struct Rule: Equatable {
        var lead: Int?
        var freeTime: Int?
    }

    /// The four cases the settings list: each alarm on a day with a class in its half of
    /// the day, and on a day without.
    enum Case: String, Identifiable {
        case morningClass, morningFree, napClass, napFree
        var id: String { rawValue }
        var hasClass: Bool { self == .morningClass || self == .napClass }
        var title: String {
            switch self {
            case .morningClass: return "上午有课"
            case .morningFree: return "上午没课"
            case .napClass: return "下午有课"
            case .napFree: return "下午没课"
            }
        }
    }

    /// Switched from the page through `setOn`, which asks for permission first.
    @Published private(set) var morningOn = false { didSet { save(); refresh() } }
    /// Minutes before the first morning class.
    @Published var morningLead = 60 { didSet { save(); refresh() } }
    @Published private(set) var napOn = false { didSet { save(); refresh() } }
    /// Minutes before the first class after the noon break.
    @Published var napLead = 15 { didSet { save(); refresh() } }
    /// Each case of an alarm is switched by itself; one that is off reads 不响.
    @Published var morningClassOn = true { didSet { save(); refresh() } }
    @Published var morningFreeOn = true { didSet { save(); refresh() } }
    @Published var napClassOn = true { didSet { save(); refresh() } }
    @Published var napFreeOn = true { didSet { save(); refresh() } }
    /// When an alarm rings on a day without a class in its half of the day, in minutes since midnight.
    @Published var morningFreeTime = 8 * 60 + 30 { didSet { save(); refresh() } }
    @Published var napFreeTime = 14 * 60 { didSet { save(); refresh() } }
    /// 节假日响铃. Off: weekends and days off do not ring, make-up days still do.
    @Published var holidaysOn = true { didSet { save(); refresh() } }
    /// 稍后再响: how long after the button the alarm rings again, 1 to 30 minutes.
    @Published var snoozeMinutes = 5 { didSet { save(); refresh() } }
    /// The alarms the system holds that have yet to ring, soonest first.
    @Published private(set) var planned: [Planned] = []
    /// 跳过这一次: the alarm left out, by kind, until its time has passed.
    @Published private(set) var skipped: [String: Planned] = [:]
    /// 调整下一次, by the id of the alarm it moves.
    @Published private(set) var adjustments: [String: Adjustment] = [:]
    /// The kinds a skip or a one-off time is being applied to; another one waits for it.
    @Published private(set) var updating: Set<String> = []
    @Published private(set) var message: String?
    /// Nil until the system has been asked what it allows.
    @Published private(set) var permission: Permission?
    /// The system's question is on screen: the switches wait for the answer.
    @Published private(set) var requestingPermission = false
    /// The ringtone picked from a file. Nil: the system's.
    @Published private(set) var customSound: RoutineAlarmSound?
    @Published private(set) var importingSound = false

    static let morningLeads = [30, 45, 60, 90]
    static let napLeads = [10, 15, 20, 30]
    static let snoozeRange = 1...30
    /// A class beginning before this (minutes) is a morning class.
    private static let morningEnds = 12 * 60
    /// From here on a class is an evening class, which is not what a nap ends for.
    private static let afternoonEnds = 18 * 60
    /// Written whenever the settings are read or saved. That it reads back says UserDefaults can be read.
    private static let loadedKey = "cpu.routineAlarm.loaded"
    private static let recordsKey = "cpu.routineAlarm.reservations"
    private static let skippedKey = "cpu.routineAlarm.skipped"
    private static let adjustmentsKey = "cpu.routineAlarm.adjustments"
    private static let soundKey = "cpu.routineAlarm.sound"
    private let defaults = UserDefaults.standard
    private let soundStore = RoutineAlarmSoundStore()
    private var records: [String: Reservation] = [:]
    /// Skipped alarms the user asked back, until the system holds them again.
    private var restoring: Set<String> = []
    private var loaded = false
    private var loading = false
    private var revision = 0
    private var refreshing: Task<Void, Never>?
    private var alarmUpdates: Task<Void, Never>?
    private var permissionUpdates: Task<Void, Never>?
    private var unlock: AnyCancellable?
    /// Asks the system for a background refresh around the given date (`LiveActivityBackgroundRefresh`).
    var scheduleBackgroundWakeup: ((Date) -> Void)?

    private init() {
        loadIfReadable()
        if !loaded {
            unlock = NotificationCenter.default.publisher(for: UIApplication.protectedDataDidBecomeAvailableNotification)
                .sink { [weak self] _ in
                    MainActor.assumeIsolated {
                        self?.loadIfReadable()
                        self?.refresh()
                    }
                }
        }
    }

    /// After a restart and until the first unlock, UserDefaults reads as empty and the saved
    /// timetable cannot be opened. A launch in the background then (a refresh, an alarm being
    /// stopped) would take that for the truth: plan nothing, cancel every alarm and save the
    /// switches as off. So nothing is read, planned or saved until storage can be read.
    private func loadIfReadable() {
        guard !loaded, defaults.object(forKey: Self.loadedKey) != nil || UIApplication.shared.isProtectedDataAvailable else { return }
        loading = true
        morningOn = defaults.bool(forKey: "cpu.routineAlarm.morning")
        morningLead = defaults.object(forKey: "cpu.routineAlarm.morningLead") as? Int ?? 60
        napOn = defaults.bool(forKey: "cpu.routineAlarm.nap")
        napLead = defaults.object(forKey: "cpu.routineAlarm.napLead") as? Int ?? 15
        morningClassOn = defaults.object(forKey: "cpu.routineAlarm.morningClass") as? Bool ?? true
        napClassOn = defaults.object(forKey: "cpu.routineAlarm.napClass") as? Bool ?? true
        // A day without class rings too, unless switched off. Whoever had an alarm on before
        // such days could ring keeps it as it was: only days with a class.
        morningFreeOn = defaults.object(forKey: "cpu.routineAlarm.morningFree") as? Bool ?? !morningOn
        napFreeOn = defaults.object(forKey: "cpu.routineAlarm.napFree") as? Bool ?? !napOn
        morningFreeTime = defaults.object(forKey: "cpu.routineAlarm.morningFreeTime") as? Int ?? 8 * 60 + 30
        napFreeTime = defaults.object(forKey: "cpu.routineAlarm.napFreeTime") as? Int ?? 14 * 60
        holidaysOn = defaults.object(forKey: "cpu.routineAlarm.holidays") as? Bool ?? true
        let snooze = defaults.object(forKey: "cpu.routineAlarm.snooze") as? Int ?? 5
        snoozeMinutes = min(max(snooze, Self.snoozeRange.lowerBound), Self.snoozeRange.upperBound)
        skipped = read(Self.skippedKey) ?? [:]
        adjustments = read(Self.adjustmentsKey) ?? [:]
        // A ringtone whose file is gone would ring silently: back to the system's.
        if let sound: RoutineAlarmSound = read(Self.soundKey), sound.isValid,
           FileManager.default.fileExists(atPath: soundStore.url(for: sound).path) {
            customSound = sound
        } else {
            defaults.removeObject(forKey: Self.soundKey)
        }
        if let saved: [String: Reservation] = read(Self.recordsKey) {
            records = saved
        } else if let old = defaults.dictionary(forKey: "cpu.routineAlarm.ids") as? [String: String] {
            // The version before kept only "kind@date|fire|title" against the alarm's id. Read
            // those in, so its alarms are replaced by ones that can be snoozed, not left behind.
            for (key, raw) in old {
                let parts = key.split(separator: "|", maxSplits: 2, omittingEmptySubsequences: false)
                let name = parts.first?.split(separator: "@") ?? []
                guard parts.count == 3, name.count == 2, let id = UUID(uuidString: raw), let stamp = Double(parts[1]) else { continue }
                let item = Planned(kind: String(name[0]), date: String(name[1]),
                                   fire: Date(timeIntervalSince1970: stamp), title: String(parts[2]))
                records[item.id] = Reservation(id: id, item: item, snooze: nil)
            }
            write(records, Self.recordsKey)
            defaults.removeObject(forKey: "cpu.routineAlarm.ids")
        }
        loading = false
        loaded = true
        unlock = nil
        defaults.set(true, forKey: Self.loadedKey)
        removeUnusedSounds()
    }

    static var supported: Bool {
        if #available(iOS 26.0, *) { return true }
        return false
    }

    private func save() {
        guard loaded, !loading else { return }
        defaults.set(morningOn, forKey: "cpu.routineAlarm.morning")
        defaults.set(morningLead, forKey: "cpu.routineAlarm.morningLead")
        defaults.set(napOn, forKey: "cpu.routineAlarm.nap")
        defaults.set(napLead, forKey: "cpu.routineAlarm.napLead")
        defaults.set(morningClassOn, forKey: "cpu.routineAlarm.morningClass")
        defaults.set(morningFreeOn, forKey: "cpu.routineAlarm.morningFree")
        defaults.set(napClassOn, forKey: "cpu.routineAlarm.napClass")
        defaults.set(napFreeOn, forKey: "cpu.routineAlarm.napFree")
        defaults.set(morningFreeTime, forKey: "cpu.routineAlarm.morningFreeTime")
        defaults.set(napFreeTime, forKey: "cpu.routineAlarm.napFreeTime")
        defaults.set(holidaysOn, forKey: "cpu.routineAlarm.holidays")
        defaults.set(snoozeMinutes, forKey: "cpu.routineAlarm.snooze")
        defaults.set(true, forKey: Self.loadedKey)
    }

    private func read<Value: Decodable>(_ key: String) -> Value? {
        defaults.data(forKey: key).flatMap { try? JSONDecoder().decode(Value.self, from: $0) }
    }

    private func write<Value: Encodable>(_ value: Value, _ key: String) {
        defaults.set(try? JSONEncoder().encode(value), forKey: key)
    }

    func isOn(_ item: Case) -> Bool {
        switch item {
        case .morningClass: return morningClassOn
        case .morningFree: return morningFreeOn
        case .napClass: return napClassOn
        case .napFree: return napFreeOn
        }
    }

    /// Minutes before class for a case with a class, the minute of the day for one without.
    func value(_ item: Case) -> Int {
        switch item {
        case .morningClass: return morningLead
        case .morningFree: return morningFreeTime
        case .napClass: return napLead
        case .napFree: return napFreeTime
        }
    }

    func set(_ item: Case, on: Bool, value: Int) {
        switch item {
        case .morningClass: (morningClassOn, morningLead) = (on, value)
        case .morningFree: (morningFreeOn, morningFreeTime) = (on, min(max(value, 0), 1439))
        case .napClass: (napClassOn, napLead) = (on, value)
        case .napFree: (napFreeOn, napFreeTime) = (on, min(max(value, 0), 1439))
        }
    }

    private var morningRule: Rule? {
        morningOn ? Rule(lead: morningClassOn ? morningLead : nil, freeTime: morningFreeOn ? morningFreeTime : nil) : nil
    }
    private var napRule: Rule? {
        napOn ? Rule(lead: napClassOn ? napLead : nil, freeTime: napFreeOn ? napFreeTime : nil) : nil
    }

    func isOn(kind: String) -> Bool { kind == "morning" ? morningOn : napOn }

    // MARK: Permission

    /// The switch of an alarm. Switching one on is the only moment the system's question
    /// comes up; without permission the switch stays off.
    func setOn(_ on: Bool, kind: String) async {
        guard !requestingPermission else { return }
        if on { guard await authorize() else { return } }
        if kind == "morning" { morningOn = on } else { napOn = on }
    }

    /// 完成 in a case's editor. False: nothing was saved, and `message` says why.
    func saveCase(_ item: Case, on: Bool, value: Int) async -> Bool {
        guard !requestingPermission else { return false }
        if on, isOn(kind: item == .morningClass || item == .morningFree ? "morning" : "nap") {
            guard await authorize() else { return false }
        }
        set(item, on: on, value: value)
        return true
    }

    /// 允许闹钟 on the page, for alarms that are on without the system ever having been asked.
    func requestPermission() async {
        guard !requestingPermission, await authorize() else { return }
        requestRefresh()
    }

    /// Reads what the system allows and keeps following it, so the page is right on
    /// coming back from Settings. Never asks.
    func readPermission() {
        #if canImport(AlarmKit)
        guard #available(iOS 26.0, *) else { return }
        permission = Permission(AlarmManager.shared.authorizationState)
        guard permissionUpdates == nil else { return }
        permissionUpdates = Task { @MainActor [weak self] in
            for await state in AlarmManager.shared.authorizationUpdates {
                guard let self else { return }
                let value = Permission(state)
                guard value != self.permission else { continue }
                self.permission = value
                self.requestRefresh()
            }
        }
        #endif
    }

    /// 重试 on the failure alert.
    func retry() {
        readPermission()
        requestRefresh()
    }

    private func authorize() async -> Bool {
        #if canImport(AlarmKit)
        guard #available(iOS 26.0, *) else { return false }
        let manager = AlarmManager.shared
        do {
            var state = manager.authorizationState
            if state == .notDetermined {
                requestingPermission = true
                defer { requestingPermission = false }
                state = try await manager.requestAuthorization()
            }
            permission = Permission(state)
            guard state == .authorized else {
                message = "尚未允许闹钟，请在系统设置中开启闹钟权限。"
                return false
            }
            return true
        } catch {
            message = "暂时无法开启闹钟，请稍后再试。"
            return false
        }
        #else
        return false
        #endif
    }

    // MARK: Ringtone

    /// Nil: back to the system's ringtone. The alarms waiting are scheduled again with it.
    func setCustomSound(_ sound: RoutineAlarmSound?) {
        guard loaded, sound != customSound else { return }
        customSound = sound
        if let sound { write(sound, Self.soundKey) } else { defaults.removeObject(forKey: Self.soundKey) }
        requestRefresh()
        removeUnusedSounds()
    }

    /// 从文件导入铃声. Throws what `RoutineAlarmSoundStore` says about a file it cannot use.
    func importSound(from source: URL) async throws {
        guard !importingSound else { return }
        importingSound = true
        defer {
            importingSound = false
            removeUnusedSounds()
        }
        let store = soundStore
        let sound = try await Task.detached(priority: .userInitiated) {
            try store.importSound(from: source)
        }.value
        setCustomSound(sound)
    }

    /// A ringtone is kept while an alarm the system holds still rings with it.
    private func removeUnusedSounds() {
        guard loaded, !importingSound else { return }
        var kept = Set(records.values.compactMap { $0.sound?.fileName })
        if let customSound { kept.insert(customSound.fileName) }
        soundStore.removeUnusedSounds(keeping: kept)
    }

    /// Whether an alarm like this one still rings: its alarm is on, and so is its case.
    private func rings(_ item: Planned) -> Bool {
        switch (item.kind, item.hasClass) {
        case ("morning", true): return morningOn && morningClassOn
        case ("morning", false): return morningOn && morningFreeOn
        case (_, true): return napOn && napClassOn
        default: return napOn && napFreeOn
        }
    }

    /// 节假日响铃 off: a make-up day rings, a day off does not, and of the rest Saturday
    /// and Sunday are skipped, with or without a class.
    static func rings(on date: String, in record: NativeWidgetLocalSchedule.Record, holidays: Bool) -> Bool {
        guard !holidays else { return true }
        if record.makeupDays?.contains(date) == true { return true }
        if record.offDays?.contains(date) == true { return false }
        // The term's own table may not list a statutory holiday (an older file lists none).
        if ChineseCalendarInfo.info(forDate: date)?.isStatutoryHoliday == true { return false }
        guard let noon = ScheduleShortcutReader.moment(date, minute: 12 * 60) else { return true }
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = ScheduleShortcutReader.zone
        let weekday = calendar.component(.weekday, from: noon)
        return weekday != 1 && weekday != 7
    }

    /// The alarms the timetable calls for, from now to seven days ahead.
    static func plan(record: NativeWidgetLocalSchedule.Record?, morning: Rule?, nap: Rule?,
                     holidays: Bool = true, now: Date = .now, days: Int = 7) -> [Planned] {
        guard let record else { return [] }
        let today = ScheduleShortcutReader.today(now)
        var result: [Planned] = []
        var date = today.date
        for _ in 0..<days {
            // Nil is a date outside the saved term, which gets no alarm. A day of the term
            // with nothing on it (a weekend, a holiday) is a day without class.
            if let meetings = ScheduleShortcutReader.meetings(on: date, in: record),
               rings(on: date, in: record, holidays: holidays) {
                if let morning {
                    if let first = meetings.first, first.start < morningEnds {
                        if let lead = morning.lead {
                            append("morning", date: date, minute: first.start - lead, hasClass: true,
                                   title: "早课：\(first.start.clockText)「\(first.name)」")
                        }
                    } else if let time = morning.freeTime, free(time, in: meetings) {
                        append("morning", date: date, minute: time, hasClass: false, title: "早安，该起床了")
                    }
                }
                if let nap {
                    if let afternoon = meetings.first(where: { $0.start >= morningEnds && $0.start < afternoonEnds }) {
                        if let lead = nap.lead,
                           // Only after a break: a class running into the afternoon is not one.
                           !meetings.contains(where: { $0.start < morningEnds && $0.end > afternoon.start - 30 }) {
                            append("nap", date: date, minute: afternoon.start - lead, hasClass: true,
                                   title: "午休结束：\(afternoon.start.clockText)「\(afternoon.name)」")
                        }
                    } else if let time = nap.freeTime, free(time, in: meetings) {
                        append("nap", date: date, minute: time, hasClass: false, title: "午休结束，该醒啦")
                    }
                }
            }
            guard let next = ScheduleShortcutReader.date(byAdding: 1, to: date) else { break }
            date = next
        }
        return result

        func append(_ kind: String, date: String, minute: Int, hasClass: Bool, title: String) {
            guard minute >= 0, let fire = ScheduleShortcutReader.moment(date, minute: minute), fire > now else { return }
            result.append(Planned(kind: kind, date: date, fire: fire, title: title, hasClass: hasClass))
        }

        /// A set time of day never rings in the middle of a class.
        func free(_ minute: Int, in meetings: [ScheduleShortcutReader.Meeting]) -> Bool {
            !meetings.contains { $0.start <= minute && minute < $0.end }
        }
    }

    // MARK: Skipping and moving the next alarm

    /// The next alarm of a kind the system holds.
    func nextItem(for kind: String) -> Planned? {
        planned.first { $0.kind == kind && $0.fire > .now }
    }

    /// The skipped alarm of a kind, while its time is still ahead.
    func skippedItem(for kind: String) -> Planned? {
        guard let item = skipped[kind], rings(item), item.fire > .now else { return nil }
        return item
    }

    /// The one-off time of a kind that has yet to ring.
    func adjustment(for kind: String) -> Adjustment? {
        adjustments.values.filter { $0.original.kind == kind && rings($0.original) && $0.fire > .now }
            .min { $0.fire < $1.fire }
    }

    /// Read from the system each time, so the settings row is right even before
    /// `permission` has been read (a restored backup brings alarms back on without it).
    var alarmsAllowed: Bool {
        #if canImport(AlarmKit)
        if #available(iOS 26.0, *) { return AlarmManager.shared.authorizationState == .authorized }
        #endif
        return false
    }

    /// A case of some alarm that is on still rings.
    var hasEnabledAlarms: Bool {
        (morningOn && (morningClassOn || morningFreeOn)) || (napOn && (napClassOn || napFreeOn))
    }

    /// 跳过这一次, or 恢复这一次 for the one skipped. Only an alarm still waiting can be
    /// skipped: one that is ringing or snoozed is stopped on the alarm itself.
    func toggleSkip(kind: String) {
        #if canImport(AlarmKit)
        guard #available(iOS 26.0, *), !updating.contains(kind), isOn(kind: kind), alarmsAllowed else { return }
        if skippedItem(for: kind) != nil {
            restoring.insert(kind)
            requestRefresh(kind: kind)
            return
        }
        guard let item = nextItem(for: kind), let reservation = records[item.id] else { return }
        do {
            let manager = AlarmManager.shared
            guard try manager.alarms.contains(where: { $0.id == reservation.id && $0.state == .scheduled }) else { return }
            try manager.cancel(id: reservation.id)
            records.removeValue(forKey: item.id)
            write(records, Self.recordsKey)
            // The skip is of this alarm itself, so its one-off time goes with it.
            skipped[kind] = adjustments.removeValue(forKey: item.id)?.original ?? item
            write(adjustments, Self.adjustmentsKey)
            write(skipped, Self.skippedKey)
            publish(Set(try manager.alarms.map(\.id)))
            requestRefresh(kind: kind)
        } catch {
            message = "没能跳过下一次，它可能仍会响。"
        }
        #endif
    }

    /// 调整下一次: the next alarm of a kind rings at `minutes` of its own day instead, and the
    /// days after as set. A skipped one comes back at the new time. False: nothing changed.
    @discardableResult
    func adjustNext(kind: String, minutes: Int) -> Bool {
        guard !updating.contains(kind), isOn(kind: kind), alarmsAllowed,
              let original = adjustment(for: kind)?.original ?? skippedItem(for: kind) ?? nextItem(for: kind),
              let fire = ScheduleShortcutReader.moment(original.date, minute: min(max(minutes, 0), 24 * 60 - 1)),
              fire > .now else { return false }
        if fire == original.fire {
            adjustments.removeValue(forKey: original.id)
        } else {
            adjustments[original.id] = Adjustment(original: original, fire: fire)
        }
        write(adjustments, Self.adjustmentsKey)
        if skipped[kind] != nil { restoring.insert(kind) }
        requestRefresh(kind: kind)
        return true
    }

    /// 恢复原时间.
    func clearAdjustment(kind: String) {
        guard !updating.contains(kind), let adjustment = adjustment(for: kind) else { return }
        adjustments.removeValue(forKey: adjustment.original.id)
        write(adjustments, Self.adjustmentsKey)
        requestRefresh(kind: kind)
    }

    /// Puts the one-off times into the plan. One is kept until both its original and its new
    /// time have passed: an alarm that rang early does not ring again at the original time,
    /// and one moved later is not taken for a leftover and cancelled.
    private func applyingAdjustments(to plan: [Planned], record: NativeWidgetLocalSchedule.Record?, now: Date) -> [Planned] {
        guard !adjustments.isEmpty else { return plan }
        var items = plan
        var retained: [String: Adjustment] = [:]
        for (key, adjustment) in adjustments {
            // The plan no longer lists an alarm whose time has passed: plan its day from midnight.
            guard let original = items.first(where: { $0.id == adjustment.original.id })
                    ?? ScheduleShortcutReader.moment(adjustment.original.date, minute: 0).flatMap({ midnight in
                        Self.plan(record: record, morning: morningRule, nap: napRule, holidays: holidaysOn, now: midnight, days: 1)
                            .first { $0.id == adjustment.original.id }
                    }),
                  max(original.fire, adjustment.fire) > now, rings(original),
                  original.fire != adjustment.fire else { continue }
            retained[key] = Adjustment(original: original, fire: adjustment.fire)
            items.removeAll { $0.id == original.id }
            if adjustment.fire > now {
                items.append(Planned(kind: original.kind, date: original.date, fire: adjustment.fire,
                                     title: original.title, hasClass: original.hasClass))
            }
        }
        if retained != adjustments {
            adjustments = retained
            write(adjustments, Self.adjustmentsKey)
        }
        return items.sorted { ($0.fire, $0.id) < ($1.fire, $1.id) }
    }

    // MARK: Scheduling

    /// Schedules the alarms again from the current timetable. Cheap when nothing changed.
    func refresh() {
        requestRefresh()
    }

    /// The same from a launch the system made in the background: a refresh task, or an alarm
    /// being stopped. Returns once the alarms are arranged.
    func refreshInBackground() async {
        loadIfReadable()
        guard loaded, morningOn || napOn || !records.isEmpty else { return }
        requestRefresh()
        await refreshing?.value
    }

    private func requestRefresh(kind: String? = nil) {
        guard loaded, !loading else { return }
        if let kind { updating.insert(kind) }
        revision += 1
        guard refreshing == nil else { return }
        refreshing = Task { @MainActor in
            // A case and its time change together: plan once for both.
            try? await Task.sleep(nanoseconds: 300_000_000)
            while true {
                let revision = self.revision
                await reconcile(revision: revision)
                if revision == self.revision { break }
            }
            if !updating.isEmpty { updating = [] }
            refreshing = nil
            requestBackgroundWakeup()
        }
    }

    /// The seven days gain one at each midnight. A wake-up then tops the alarms up on days
    /// the app is not opened and no alarm is stopped, such as a skipped one.
    private func requestBackgroundWakeup() {
        guard permission == .authorized, morningOn || napOn,
              let tomorrow = ScheduleShortcutReader.date(byAdding: 1, to: ScheduleShortcutReader.today().date),
              let midnight = ScheduleShortcutReader.moment(tomorrow, minute: 0) else { return }
        scheduleBackgroundWakeup?(midnight)
    }

    private func reconcile(revision: Int) async {
        #if canImport(AlarmKit)
        guard #available(iOS 26.0, *) else { planned = []; return }
        // What went wrong last time is asked again; it comes back if it still does.
        message = nil
        // Never switched on, or switched off with nothing left to cancel.
        if records.isEmpty, !morningOn, !napOn {
            planned = []
            return
        }
        let manager = AlarmManager.shared
        observeAlarms()
        let now = Date()
        let record = ScheduleShortcutReader.record()
        let plan = applyingAdjustments(
            to: Self.plan(record: record, morning: morningRule, nap: napRule, holidays: holidaysOn, now: now),
            record: record, now: now)
        // A skip lasts until its time has passed, and follows the timetable until then.
        var retained: [String: Planned] = [:]
        for (kind, item) in skipped where rings(item) {
            guard let record, Self.rings(on: item.date, in: record, holidays: holidaysOn) else { continue }
            let current = plan.first { $0.id == item.id } ?? item
            if current.fire > now, rings(current) { retained[kind] = current }
        }
        if retained != skipped {
            skipped = retained
            write(skipped, Self.skippedKey)
        }
        restoring.formIntersection(Set(skipped.keys))
        // Soonest first: when the system holds no more, it is the far ones that go without.
        let items = plan.filter { skipped[$0.kind]?.id != $0.id || restoring.contains($0.kind) }
            .sorted { ($0.fire, $0.id) < ($1.fire, $1.id) }

        // Only read here. The question is asked when the user switches an alarm on (`setOn`),
        // never by a refresh: at launch, or in the background, it would come out of nowhere.
        permission = Permission(manager.authorizationState)
        guard items.isEmpty || permission == .authorized else {
            // The page says what is missing, with a button that asks or opens Settings.
            planned = []
            return
        }
        let desired = Dictionary(items.map { ($0.id, $0) }, uniquingKeysWith: { first, _ in first })
        do {
            let current = Dictionary(try manager.alarms.map { ($0.id, $0) }, uniquingKeysWith: { first, _ in first })
            for (key, reservation) in records {
                guard let alarm = current[reservation.id] else {
                    // It rang and was stopped, or the system let go of it: nothing left to track.
                    records.removeValue(forKey: key)
                    continue
                }
                // Ringing or snoozed: its time has passed, so the plan no longer lists it, and a
                // timetable refresh must not silence it. Only switching it off does.
                if isActive(alarm), rings(reservation.item),
                   record.map({ Self.rings(on: reservation.item.date, in: $0, holidays: holidaysOn) }) ?? true { continue }
                if reservation.item == desired[key], isCurrent(reservation) { continue }
                try manager.cancel(id: reservation.id)
                records.removeValue(forKey: key)
                write(records, Self.recordsKey)
            }
            write(records, Self.recordsKey)
            for item in items {
                // A setting changed meanwhile: start over from the new plan.
                guard revision == self.revision else { break }
                if let reservation = records[item.id] {
                    if let alarm = current[reservation.id], isActive(alarm) { continue }
                    if reservation.item == item, isCurrent(reservation) { continue }
                }
                do {
                    try await schedule(item)
                } catch AlarmManager.AlarmError.maximumLimitReached {
                    // The system holds no more: give up the furthest alarm for this nearer one.
                    guard let later = records.values
                        .filter({ $0.item.fire > item.fire && current[$0.id].map { !isActive($0) } != false })
                        .max(by: { $0.item.fire < $1.item.fire }) else { throw AlarmManager.AlarmError.maximumLimitReached }
                    try manager.cancel(id: later.id)
                    records.removeValue(forKey: later.item.id)
                    write(records, Self.recordsKey)
                    try await schedule(item)
                }
            }
        } catch AlarmManager.AlarmError.maximumLimitReached {
            message = "有些闹钟没能开启。"
        } catch {
            message = "闹钟没能更新，原来的可能仍会响。"
        }
        if let alarms = try? manager.alarms { publish(Set(alarms.map(\.id))) }
        removeUnusedSounds()
        #else
        planned = []
        #endif
    }

    /// Scheduled with the snooze length and ringtone set now.
    private func isCurrent(_ reservation: Reservation) -> Bool {
        reservation.snooze == snoozeMinutes && reservation.sound == customSound
    }

    /// What the settings list: the alarms the system really holds, not the ones asked for.
    private func publish(_ held: Set<UUID>) {
        let now = Date()
        planned = records.values.filter { held.contains($0.id) && $0.item.fire > now }
            .map(\.item).sorted { ($0.fire, $0.id) < ($1.fire, $1.id) }
        // A skipped alarm asked back is no longer skipped once the system holds it again.
        let restored = restoring.filter { kind in
            guard let item = skipped[kind] else { return false }
            return planned.contains { $0.id == item.id }
        }
        guard !restored.isEmpty else { return }
        for kind in restored {
            skipped.removeValue(forKey: kind)
            restoring.remove(kind)
        }
        write(skipped, Self.skippedKey)
    }

    #if canImport(AlarmKit)
    /// An alarm stopped or snoozed on the lock screen changes the list while the page is open.
    @available(iOS 26.0, *)
    private func observeAlarms() {
        guard alarmUpdates == nil else { return }
        alarmUpdates = Task { @MainActor [weak self] in
            for await alarms in AlarmManager.shared.alarmUpdates {
                guard let self else { return }
                self.publish(Set(alarms.map(\.id)))
            }
        }
    }

    @available(iOS 26.0, *)
    private func isActive(_ alarm: Alarm) -> Bool {
        alarm.state == .alerting || alarm.state == .countdown || alarm.state == .paused
    }

    @available(iOS 26.0, *)
    private func schedule(_ item: Planned) async throws {
        let id = UUID()
        // Recorded first: an alarm the system holds without a record could never be cancelled.
        records[item.id] = Reservation(id: id, item: item, snooze: snoozeMinutes, sound: customSound)
        write(records, Self.recordsKey)
        do {
            _ = try await AlarmManager.shared.schedule(id: id, configuration: configuration(for: item, id: id))
        } catch {
            records.removeValue(forKey: item.id)
            write(records, Self.recordsKey)
            throw error
        }
    }

    @available(iOS 26.0, *)
    private func configuration(for item: Planned, id: UUID) -> AlarmManager.AlarmConfiguration<CPURoutineAlarmMetadata> {
        let title = LocalizedStringResource(stringLiteral: item.title)
        let snooze = AlarmButton(text: "稍后再响", textColor: .white, systemImageName: "zzz")
        let alert: AlarmPresentation.Alert
        if #available(iOS 26.1, *) {
            alert = AlarmPresentation.Alert(title: title, secondaryButton: snooze, secondaryButtonBehavior: .countdown)
        } else {
            alert = AlarmPresentation.Alert(title: title,
                                            stopButton: AlarmButton(text: "关闭", textColor: .white, systemImageName: "stop.circle"),
                                            secondaryButton: snooze, secondaryButtonBehavior: .countdown)
        }
        // The countdown is what 稍后再响 shows until the alarm rings again (`RoutineAlarmLiveActivityWidget`).
        let attributes = AlarmAttributes(
            presentation: AlarmPresentation(alert: alert, countdown: AlarmPresentation.Countdown(title: "稍后再响")),
            metadata: CPURoutineAlarmMetadata(kind: item.kind, date: item.date, title: item.title),
            tintColor: Color(red: 15 / 255, green: 143 / 255, blue: 127 / 255))
        return .init(countdownDuration: Alarm.CountdownDuration(preAlert: nil, postAlert: TimeInterval(snoozeMinutes * 60)),
                     schedule: .fixed(item.fire), attributes: attributes,
                     stopIntent: CPUStopRoutineAlarmIntent(alarmID: id),
                     sound: customSound.map { .named($0.fileName) } ?? .default)
    }
    #endif
}

private extension Int {
    var clockText: String { String(format: "%02d:%02d", self / 60, self % 60) }
}

#if canImport(AlarmKit)
@available(iOS 26.0, *)
private extension NativeRoutineAlarms.Permission {
    init(_ state: AlarmManager.AuthorizationState) {
        switch state {
        case .authorized: self = .authorized
        case .denied: self = .denied
        default: self = .notDetermined
        }
    }
}
#endif

extension ScheduleShortcutReader {
    /// The moment at `minute` of `date` in the timetable's time zone.
    static func moment(_ date: String, minute: Int) -> Date? {
        let parts = date.split(separator: "-").compactMap { Int($0) }
        guard parts.count == 3 else { return nil }
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = zone
        return calendar.date(from: DateComponents(year: parts[0], month: parts[1], day: parts[2],
                                                  hour: minute / 60, minute: minute % 60))
    }
}

/// 上课闹钟 settings.
@available(iOS 17.0, *)
struct NativeRoutineAlarmSettingsPage: View {
    var body: some View {
        Group {
            if #available(iOS 26.0, *) {
                NativeRoutineAlarmCards()
            } else {
                ContentUnavailableView("上课闹钟需要 iOS 26", systemImage: "alarm",
                                       description: Text("升级系统后，让早课和午休闹钟跟着课表走。"))
            }
        }
        .navigationTitle("上课闹钟")
        .navigationBarTitleDisplayMode(.inline)
    }

    static func valueText(_ item: NativeRoutineAlarms.Case, _ value: Int) -> String {
        item.hasClass ? "课前 \(text(value))" : ScheduleShortcutReader.clock(value)
    }

    static func text(_ minutes: Int) -> String {
        minutes < 60 ? "\(minutes) 分钟" : minutes % 60 == 0 ? "\(minutes / 60) 小时" : "\(minutes / 60) 小时 \(minutes % 60) 分"
    }

    /// 「今天 07:30」「明天 07:30」, the weekday within a week, the date beyond it.
    static func dateText(_ date: Date, now: Date = .now) -> String {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = ScheduleShortcutReader.zone
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "zh_CN")
        formatter.timeZone = ScheduleShortcutReader.zone
        let days = calendar.dateComponents([.day], from: calendar.startOfDay(for: now), to: calendar.startOfDay(for: date)).day ?? 0
        switch days {
        case 0: formatter.dateFormat = "'今天' HH:mm"
        case 1: formatter.dateFormat = "'明天' HH:mm"
        case 2..<7: formatter.dateFormat = "EEE HH:mm"
        default: formatter.dateFormat = "M月d日 HH:mm"
        }
        return formatter.string(from: date)
    }
}

/// The page itself, as NapTable lays its own out: a card for each alarm (switch, what
/// happens next, a row for each of its two cases, 调整下一次), 节假日响铃 under them, the
/// ringtone and snooze length behind the gear. 接下来 at the bottom is 药大拾间's own.
@available(iOS 26.0, *)
private struct NativeRoutineAlarmCards: View {
    @ObservedObject private var alarms = NativeRoutineAlarms.shared
    @Environment(\.openURL) private var openURL
    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var editing: NativeRoutineAlarms.Case?
    @State private var adjusting: AdjustingKind?
    @State private var showingOptions = false
    @State private var failure: String?
    /// The term of the saved timetable the alarms follow. Nil: there is none yet.
    @State private var semester: String?

    private struct AdjustingKind: Identifiable {
        let kind: String
        var id: String { kind }
    }

    private var accent: Color { .cpuBrand }
    private var dark: Bool { colorScheme == .dark }
    private var surface: Color { Color(uiColor: .secondarySystemGroupedBackground) }
    private func tint(_ opacity: Double) -> Color { Color.cpuBrand.opacity(opacity) }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                introduction
                if alarms.permission == .denied {
                    notice("闹钟权限已关闭", action: "去开启", actionIcon: "arrow.up.forward.app") {
                        if let url = URL(string: UIApplication.openSettingsURLString) { openURL(url) }
                    }
                } else if alarms.permission == .notDetermined, alarms.hasEnabledAlarms {
                    notice("允许后，已开启的闹钟才会响铃", action: "允许闹钟", actionIcon: "bell") {
                        Task { await alarms.requestPermission() }
                    }
                }
                card("morning")
                card("nap")
                Label("静音或专注时也会响铃，请按需开启。", systemImage: "speaker.wave.2")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                    .frame(maxWidth: .infinity, alignment: .center)
                    .padding(.horizontal, 8)
                holidaysToggle
                if (alarms.morningOn || alarms.napOn) && alarms.permission == .authorized { upcoming }
            }
            .frame(maxWidth: 620)
            .padding(.horizontal, 20)
            .padding(.top, 12)
            .padding(.bottom, 28)
            .frame(maxWidth: .infinity)
        }
        .background(Color(uiColor: .systemGroupedBackground).ignoresSafeArea())
        .scrollEdgeEffectStyle(.soft, for: .top)
        .onAppear {
            semester = ScheduleShortcutReader.record()?.semester
            alarms.readPermission()
            alarms.refresh()
        }
        .onChange(of: alarms.message, initial: true) { _, message in
            // Without permission the bar at the top says so, and a case's editor reports its own failure.
            if alarms.permission != .denied, editing == nil { failure = message }
        }
        .alert("闹钟未能更新", isPresented: Binding(get: { failure != nil }, set: { if !$0 { failure = nil } })) {
            Button("重试") { alarms.retry() }
            Button("知道了", role: .cancel) {}
        } message: {
            Text(failure ?? "")
        }
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button {
                    showingOptions = true
                } label: {
                    Label("闹钟设置", systemImage: "gearshape")
                }
            }
        }
        .sheet(isPresented: $showingOptions) {
            NativeRoutineAlarmOptions(alarms: alarms)
                .tint(.cpuBrand)
        }
        .sheet(item: $editing) { item in
            NativeRoutineAlarmCaseEditor(item: item, alarms: alarms)
                .tint(.cpuBrand)
        }
        .sheet(item: $adjusting) { item in
            NativeRoutineAlarmNextAdjuster(kind: item.kind, alarms: alarms)
                .tint(.cpuBrand)
        }
    }

    /// Which timetable the alarms follow, or what to do first when there is none.
    private var introduction: some View {
        VStack(alignment: .leading, spacing: 8) {
            if let semester {
                Label(Self.termName(semester).map { "跟随 \($0)课表" } ?? "跟随 \(semester) 学期课表", systemImage: "calendar")
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
            } else {
                Text("先登录并刷新一次课表，让闹钟跟着课程走。")
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
            }
        }
        .padding(.horizontal, 4)
        .padding(.bottom, 4)
    }

    /// A term id as the timetable's heading names it: "2026-2027-1" is
    /// "2026–27 第一学期". Nil for an id of another form, which is shown as it is.
    private static func termName(_ id: String) -> String? {
        guard let match = id.wholeMatch(of: #/\s*(\d{4})-(\d{4})-([1-3])\s*/#) else { return nil }
        let term = ["1": "第一学期", "2": "第二学期", "3": "第三学期"][String(match.3)] ?? ""
        return "\(match.1)–\(match.2.suffix(2)) \(term)"
    }

    private func title(_ kind: String) -> String { kind == "morning" ? "早课闹钟" : "午休闹钟" }
    private func icon(_ kind: String) -> String { kind == "morning" ? "sunrise.fill" : "moon.zzz.fill" }

    private func card(_ kind: String) -> some View {
        let on = alarms.isOn(kind: kind)
        let shape = RoundedRectangle(cornerRadius: 28, style: .continuous)
        return VStack(alignment: .leading, spacing: 16) {
            HStack(spacing: 12) {
                HStack(spacing: 12) {
                    Image(systemName: icon(kind))
                        .font(.system(size: 22, weight: .medium))
                        .foregroundStyle(accent)
                        .frame(width: 46, height: 46)
                        .background(tint(0.10), in: RoundedRectangle(cornerRadius: 15))
                        .accessibilityHidden(true)
                    VStack(alignment: .leading, spacing: 4) {
                        Text(title(kind)).font(.headline)
                        Text(kind == "morning" ? "早课早起，没课多睡一会儿" : "休息一下，下午也有精神")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                }
                Spacer(minLength: 8)
                Toggle(title(kind), isOn: Binding(
                    get: { alarms.isOn(kind: kind) },
                    set: { on in Task { await alarms.setOn(on, kind: kind) } }
                ))
                .labelsHidden()
                .tint(accent)
                .disabled(alarms.requestingPermission)
                .accessibilityLabel(title(kind))
            }

            // The one place in the card that says what the alarm is doing.
            status(kind)

            VStack(spacing: 0) {
                caseRow(kind == "morning" ? .morningClass : .napClass, kind: kind, dimmed: !on)
                Rectangle().fill(tint(0.12)).frame(height: 1).padding(.leading, 14)
                caseRow(kind == "morning" ? .morningFree : .napFree, kind: kind, dimmed: !on)
            }
            .background(tint(dark ? 0.12 : 0.06), in: RoundedRectangle(cornerRadius: 18))

            if showsAdjustment(kind) {
                let buttonShape = ConcentricRectangle(corners: .concentric(minimum: 12), isUniform: true)
                Button {
                    adjusting = AdjustingKind(kind: kind)
                } label: {
                    HStack(spacing: 8) {
                        Image(systemName: "clock.arrow.circlepath")
                            .font(.system(size: 17, weight: .semibold))
                            .frame(width: 20, height: 20)
                            .accessibilityHidden(true)
                        Text("调整下一次")
                    }
                    .font(.subheadline.weight(.semibold))
                    .frame(maxWidth: .infinity, minHeight: 44)
                    .padding(.horizontal, 12)
                    .background(tint(dark ? 0.16 : 0.09), in: buttonShape)
                    .contentShape(buttonShape)
                }
                .buttonStyle(NativeRoutineAlarmAdjustButtonStyle())
                .foregroundStyle(accent)
                .accessibilityLabel("\(title(kind))，调整下一次")
                .accessibilityHint("只改最近一次的时间，或跳过这一次")
            }
        }
        .padding(20)
        .background {
            shape
                .fill(surface)
                .overlay {
                    shape.fill(LinearGradient(colors: [tint(dark ? 0.12 : 0.06), .clear],
                                              startPoint: .topLeading, endPoint: .bottomTrailing))
                }
        }
        .overlay {
            shape.strokeBorder(tint(dark ? 0.16 : 0.08), lineWidth: 1)
        }
        // The 调整下一次 button takes its corners from the card it sits in.
        .containerShape(shape)
        .shadow(color: .black.opacity(dark ? 0 : 0.035), radius: 14, x: 0, y: 6)
    }

    /// There is a next alarm of this kind to move or skip, or one already moved or skipped.
    private func showsAdjustment(_ kind: String) -> Bool {
        alarms.isOn(kind: kind) && alarms.permission == .authorized
            && (alarms.adjustment(for: kind) != nil || alarms.skippedItem(for: kind) != nil || alarms.nextItem(for: kind) != nil)
    }

    private func statusText(_ kind: String) -> (primary: String, icon: String, detail: String?) {
        if !alarms.isOn(kind: kind) { return ("已关闭", "bell.slash", nil) }
        if alarms.permission != .authorized { return ("需要允许闹钟", "bell.badge", nil) }
        if let skipped = alarms.skippedItem(for: kind) {
            let following = alarms.planned.first { $0.kind == kind && $0.fire > skipped.fire }
            return (following.map { "下一次 \(NativeRoutineAlarmSettingsPage.dateText($0.fire))" } ?? "暂时没有要响的闹钟", "bell.fill",
                    "已跳过 \(NativeRoutineAlarmSettingsPage.dateText(skipped.fire))")
        }
        if let next = alarms.nextItem(for: kind) {
            // 已调整 only when the system really holds the new time.
            let adjusted = alarms.adjustment(for: kind).map { $0.original.id == next.id && $0.fire == next.fire } == true
            return ("下一次 \(NativeRoutineAlarmSettingsPage.dateText(next.fire))\(adjusted ? "（已调整）" : "")", "bell.fill", nil)
        }
        if alarms.message != nil { return ("闹钟没能排上", "exclamationmark.triangle.fill", "请调整时间后重试") }
        return ("暂时没有要响的闹钟", "bell", nil)
    }

    private func status(_ kind: String) -> some View {
        let (primary, icon, detail) = statusText(kind)
        return HStack(alignment: .firstTextBaseline, spacing: 8) {
            Image(systemName: icon)
                .foregroundStyle(accent)
                .frame(width: 22)
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 3) {
                Text(primary)
                    .font(.subheadline.weight(.semibold))
                    .monospacedDigit()
                    .contentTransition(.opacity)
                if let detail {
                    Text(detail)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .monospacedDigit()
                }
            }
            .fixedSize(horizontal: false, vertical: true)
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .animation(reduceMotion ? nil : .easeInOut(duration: 0.18), value: primary)
        .accessibilityElement(children: .combine)
    }

    /// One case as a row: its name, then when it rings or 不响, and the whole row opens its
    /// editor, where its switch is.
    private func caseRow(_ item: NativeRoutineAlarms.Case, kind: String, dimmed: Bool) -> some View {
        let on = alarms.isOn(item)
        let time = NativeRoutineAlarmSettingsPage.valueText(item, alarms.value(item))
        let value = on ? time : "不响"
        return Button {
            editing = item
        } label: {
            HStack(alignment: .center, spacing: 8) {
                Text(item.title)
                    .font(.body)
                    .foregroundStyle(.primary)
                    .fixedSize(horizontal: false, vertical: true)
                    .frame(maxWidth: .infinity, alignment: .leading)
                HStack(spacing: 6) {
                    Text(value)
                        .font(on ? .system(.title3, design: .rounded, weight: .semibold) : .body)
                        .monospacedDigit()
                        .foregroundStyle(on && !dimmed ? .primary : .secondary)
                        .lineLimit(1)
                        .contentTransition(on ? .numericText() : .opacity)
                        .animation(reduceMotion ? nil : .easeInOut(duration: 0.2), value: value)
                    Image(systemName: "chevron.right")
                        .font(.footnote.weight(.semibold))
                        .foregroundStyle(.tertiary)
                        .accessibilityHidden(true)
                }
            }
            .frame(maxWidth: .infinity, minHeight: 32, alignment: .leading)
            .padding(.vertical, 12)
            .padding(.horizontal, 14)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel("\(title(kind))，\(item.title)，\(on ? time : "不响铃")")
        .accessibilityValue(on ? "已开启" : "已关闭")
        .accessibilityHint("轻点修改时间或关闭这种情况")
    }

    /// What is missing, at the top of the page: a flat bar, and only its button can be tapped.
    private func notice(_ message: String, action: String, actionIcon: String, perform: @escaping () -> Void) -> some View {
        HStack(alignment: .center, spacing: 12) {
            Label {
                Text(message)
                    .font(.subheadline)
                    .foregroundStyle(.primary)
                    .fixedSize(horizontal: false, vertical: true)
            } icon: {
                Image(systemName: "bell.slash.fill")
                    .foregroundStyle(accent)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            Button(action: perform) {
                Label(action, systemImage: actionIcon)
                    .font(.subheadline.weight(.semibold))
            }
            .buttonStyle(.glass)
            .tint(accent)
            .fixedSize()
        }
        .padding(.vertical, 12)
        .padding(.horizontal, 16)
        .background(tint(dark ? 0.16 : 0.08), in: RoundedRectangle(cornerRadius: 20, style: .continuous))
    }

    /// 节假日响铃: the switch beside what switching it off does.
    private var holidaysToggle: some View {
        HStack(spacing: 12) {
            Image(systemName: "calendar")
                .foregroundStyle(accent)
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 5) {
                Text("节假日响铃")
                    .font(.headline)
                Text("关闭后周末和放假日不响铃，调休补班日照常。")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            Toggle("节假日响铃", isOn: $alarms.holidaysOn)
                .labelsHidden()
                .toggleStyle(.switch)
                .tint(accent)
                .fixedSize()
                .accessibilityHint("关闭后周末和放假日不响铃，调休补班日照常。")
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(20)
        .background(surface, in: RoundedRectangle(cornerRadius: 24, style: .continuous))
    }

    /// 接下来: the alarms the system holds, up to six, each with the class it rings for.
    private var upcoming: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("接下来")
                .font(.headline)
            if alarms.planned.isEmpty {
                Text("未来 7 天没有要响的闹钟。")
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
            }
            ForEach(alarms.planned.prefix(6)) { item in
                HStack(spacing: 12) {
                    Image(systemName: icon(item.kind))
                        .foregroundStyle(accent)
                        .frame(width: 24)
                        .accessibilityHidden(true)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(Self.fireText(item.fire)).font(.body.weight(.semibold).monospacedDigit())
                        Text(item.title).font(.caption).foregroundStyle(.secondary).lineLimit(1)
                    }
                }
                .accessibilityElement(children: .combine)
            }
            Text("闹钟按课表自动排好未来 7 天，放假、调休、停课和调课都会跟着变。周末和假期算没课的日子，按「没课」那一行的时间响。")
                .font(.caption)
                .foregroundStyle(.secondary)
                .fixedSize(horizontal: false, vertical: true)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(20)
        .background(surface, in: RoundedRectangle(cornerRadius: 24, style: .continuous))
    }

    private static func fireText(_ date: Date) -> String {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "zh_CN")
        formatter.timeZone = ScheduleShortcutReader.zone
        formatter.dateFormat = "M月d日 EEE HH:mm"
        return formatter.string(from: date)
    }
}

/// 调整下一次 only dims while it is held down.
private struct NativeRoutineAlarmAdjustButtonStyle: ButtonStyle {
    @Environment(\.isEnabled) private var isEnabled

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .opacity(isEnabled && configuration.isPressed ? 0.7 : 1)
    }
}

/// 闹钟设置, behind the gear: the ringtone, and how long 稍后再响 waits.
@available(iOS 26.0, *)
private struct NativeRoutineAlarmOptions: View {
    @ObservedObject var alarms: NativeRoutineAlarms
    @StateObject private var preview = RoutineAlarmSoundPreview()
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.dismiss) private var dismiss
    @State private var showingImporter = false
    @State private var importError: String?

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    LabeledContent("当前铃声", value: alarms.customSound?.displayName ?? "系统默认")
                    Button {
                        preview.stop()
                        showingImporter = true
                    } label: {
                        HStack {
                            Label("从文件导入铃声", systemImage: "folder")
                            Spacer()
                            if alarms.importingSound {
                                ProgressView().accessibilityHidden(true)
                            }
                        }
                    }
                    .disabled(alarms.importingSound)
                    .accessibilityValue(alarms.importingSound ? "正在导入" : "")
                    if let sound = alarms.customSound {
                        Button {
                            if preview.isPlaying {
                                preview.stop()
                            } else {
                                do { try preview.play(sound) }
                                catch { importError = "暂时无法试听这段铃声，请重新导入后再试。" }
                            }
                        } label: {
                            Label(preview.isPlaying ? "停止试听" : "试听铃声",
                                  systemImage: preview.isPlaying ? "stop.circle" : "play.circle")
                        }
                        .disabled(alarms.importingSound)
                        Button {
                            preview.stop()
                            alarms.setCustomSound(nil)
                        } label: {
                            Label("恢复系统默认铃声", systemImage: "arrow.counterclockwise")
                        }
                        .disabled(alarms.importingSound)
                    }
                } header: {
                    Text("铃声")
                } footer: {
                    Text("导入音频的前 29 秒用作铃声，文件仅保存在本机。")
                }
                .animation(reduceMotion ? nil : .easeInOut(duration: 0.2), value: alarms.customSound != nil)

                Section {
                    Stepper(value: $alarms.snoozeMinutes, in: NativeRoutineAlarms.snoozeRange) {
                        HStack {
                            Text("延后时长")
                            Spacer()
                            Text("\(alarms.snoozeMinutes) 分钟")
                                .monospacedDigit()
                                .foregroundStyle(.secondary)
                        }
                    }
                    .accessibilityValue("\(alarms.snoozeMinutes) 分钟")
                } header: {
                    Text("稍后再响")
                } footer: {
                    Text("闹钟响起后，点「稍后再响」，会在设定的时长后再次响铃。")
                }
            }
            .scrollEdgeEffectStyle(.soft, for: .top)
            .navigationTitle("闹钟设置")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("关闭") { dismiss() }
                        .disabled(alarms.importingSound)
                }
            }
            .fileImporter(isPresented: $showingImporter, allowedContentTypes: [.audio]) { result in
                switch result {
                case .success(let url):
                    Task {
                        do { try await alarms.importSound(from: url) }
                        catch { importError = error.localizedDescription }
                    }
                case .failure:
                    importError = "无法打开所选文件，请重新选择音频文件。"
                }
            }
            .alert("铃声未能设置", isPresented: Binding(get: { importError != nil }, set: { if !$0 { importError = nil } })) {
                Button("好", role: .cancel) { importError = nil }
            } message: {
                Text(importError ?? "")
            }
        }
        // Closing it in the middle of an import would leave the new ringtone half applied.
        .interactiveDismissDisabled(alarms.importingSound)
        .onDisappear { preview.stop() }
    }
}

/// One case of an alarm: whether it rings at all and, on the wheel, how long before class
/// (a day with a class) or at what time (a day without).
@available(iOS 17.0, *)
private struct NativeRoutineAlarmCaseEditor: View {
    let item: NativeRoutineAlarms.Case
    let alarms: NativeRoutineAlarms
    @State private var enabled: Bool
    @State private var lead: Int
    @State private var time: Date
    @State private var saving = false
    @State private var saveError: String?
    @Environment(\.dismiss) private var dismiss

    /// The wheel shows a time of day with no date or zone behind it: minutes since midnight, read in GMT.
    private static let wheelZone = TimeZone(secondsFromGMT: 0)!

    init(item: NativeRoutineAlarms.Case, alarms: NativeRoutineAlarms) {
        self.item = item
        self.alarms = alarms
        let value = alarms.value(item)
        _enabled = State(initialValue: alarms.isOn(item))
        _lead = State(initialValue: value)
        _time = State(initialValue: Date(timeIntervalSinceReferenceDate: Double(value * 60)))
    }

    private var leads: [Int] {
        let options = item == .morningClass ? NativeRoutineAlarms.morningLeads : NativeRoutineAlarms.napLeads
        return options.contains(lead) ? options : (options + [lead]).sorted()
    }

    var body: some View {
        NavigationStack {
            VStack(spacing: 8) {
                // Above the wheel: a wheel's touch area reaches down over whatever sits under it.
                HStack(spacing: 12) {
                    Text("启用此闹钟")
                        .font(.body)
                        .accessibilityHidden(true)
                    Spacer(minLength: 8)
                    Toggle("启用此闹钟", isOn: $enabled)
                        .labelsHidden()
                        .tint(.cpuBrand)
                        .fixedSize()
                        .accessibilityLabel("\(item.title)时启用此闹钟")
                }
                .padding(.horizontal, 16)
                .padding(.vertical, 10)
                .background(Color(uiColor: .secondarySystemGroupedBackground),
                            in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                Group {
                    if item.hasClass {
                        Picker(item.title, selection: $lead) {
                            ForEach(leads, id: \.self) { Text(NativeRoutineAlarmSettingsPage.valueText(item, $0)).tag($0) }
                        }
                        .pickerStyle(.wheel)
                    } else {
                        DatePicker(item.title, selection: $time, displayedComponents: .hourAndMinute)
                            .datePickerStyle(.wheel)
                            .environment(\.timeZone, Self.wheelZone)
                    }
                }
                .labelsHidden()
                .opacity(enabled ? 1 : 0.4)
            }
            // The wheel and the switch hold still until the sheet closes.
            .allowsHitTesting(!saving)
            .padding(.horizontal, 20)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(Color(uiColor: .systemGroupedBackground))
            .navigationTitle(item.title)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("取消") { dismiss() }
                        .disabled(saving)
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("完成") { save() }
                        .disabled(saving)
                }
            }
            .alert("闹钟未能设置", isPresented: Binding(get: { saveError != nil }, set: { if !$0 { saveError = nil } })) {
                Button("好", role: .cancel) { saveError = nil }
            } message: {
                Text(saveError ?? "")
            }
        }
        .interactiveDismissDisabled(saving)
        .presentationDetents([.height(430)])
        .presentationDragIndicator(.visible)
    }

    private func save() {
        guard !saving else { return }
        var value = lead
        if !item.hasClass {
            var calendar = Calendar(identifier: .gregorian)
            calendar.timeZone = Self.wheelZone
            let parts = calendar.dateComponents([.hour, .minute], from: time)
            value = (parts.hour ?? 0) * 60 + (parts.minute ?? 0)
        }
        let on = enabled
        saving = true
        Task {
            // Switching a case on under an alarm that is on may bring up the system's question.
            if await alarms.saveCase(item, on: on, value: value) {
                dismiss()
            } else {
                saving = false
                saveError = alarms.message ?? "暂时无法保存闹钟，请稍后再试。"
            }
        }
    }
}

/// 调整下一次: a time for the next alarm of a kind on that one day, or skipping it. The
/// days after ring as set.
@available(iOS 17.0, *)
private struct NativeRoutineAlarmNextAdjuster: View {
    let kind: String
    @ObservedObject var alarms: NativeRoutineAlarms
    @State private var time: Date
    @State private var failure: String?
    @Environment(\.dismiss) private var dismiss

    init(kind: String, alarms: NativeRoutineAlarms) {
        self.kind = kind
        self.alarms = alarms
        _time = State(initialValue: alarms.adjustment(for: kind)?.fire ?? alarms.skippedItem(for: kind)?.fire
            ?? alarms.nextItem(for: kind)?.fire ?? Date())
    }

    private var original: Date? {
        alarms.adjustment(for: kind)?.original.fire ?? alarms.skippedItem(for: kind)?.fire ?? alarms.nextItem(for: kind)?.fire
    }
    private var calendar: Calendar {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = ScheduleShortcutReader.zone
        return calendar
    }

    var body: some View {
        // The earliest time on the wheel is the next minute, which moves while the sheet is open.
        TimelineView(.everyMinute) { context in
            editor(now: context.date)
        }
        .presentationDetents([.height(430)])
        .presentationDragIndicator(.hidden)
    }

    private func editor(now: Date) -> some View {
        let range = timeRange(now: now)
        let selection = Binding(get: {
            range.map { min(max(time, $0.lowerBound), $0.upperBound) } ?? time
        }, set: { time = $0 })
        return NavigationStack {
            ScrollView {
                VStack(spacing: 12) {
                    if let original {
                        Text("原定 \(NativeRoutineAlarmSettingsPage.dateText(original))")
                            .font(.subheadline)
                            .foregroundStyle(.secondary)
                            .monospacedDigit()
                    }
                    if let range {
                        DatePicker("响铃时间", selection: selection, in: range, displayedComponents: .hourAndMinute)
                            .datePickerStyle(.wheel)
                            .labelsHidden()
                            .environment(\.timeZone, ScheduleShortcutReader.zone)
                    } else {
                        Text("没有可调整的响铃时间。")
                            .foregroundStyle(.secondary)
                    }
                    Text("只改这一次，之后照常。")
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                    HStack(spacing: 10) {
                        if alarms.adjustment(for: kind) != nil {
                            action("恢复原时间", icon: "arrow.uturn.backward") {
                                alarms.clearAdjustment(kind: kind)
                                dismiss()
                            }
                        }
                        // As `toggleSkip` decides: one still remembered as skipped is restored.
                        let skipped = alarms.skippedItem(for: kind) != nil
                        action(skipped ? "恢复这一次" : "跳过这一次", icon: skipped ? "arrow.uturn.backward" : "forward.end") {
                            alarms.toggleSkip(kind: kind)
                            dismiss()
                        }
                    }
                    .padding(.top, 4)
                }
                .padding(.horizontal, 20)
                .padding(.bottom, 20)
            }
            .background(Color(uiColor: .systemGroupedBackground))
            .navigationTitle("调整下一次")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("取消") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("应用") { apply(selection.wrappedValue) }
                        .disabled(range == nil)
                }
            }
            .alert("没能调整", isPresented: Binding(get: { failure != nil }, set: { if !$0 { failure = nil } })) {
                Button("好", role: .cancel) { failure = nil }
            } message: {
                Text(failure ?? "")
            }
        }
    }

    /// The rest of the alarm's own day, from the next whole minute to 23:59.
    private func timeRange(now: Date) -> ClosedRange<Date>? {
        guard let original, let day = calendar.dateInterval(of: .day, for: original),
              let minute = calendar.dateInterval(of: .minute, for: now) else { return nil }
        let first = max(day.start, minute.end)
        let last = day.end.addingTimeInterval(-60)
        return first <= last ? first...last : nil
    }

    private func action(_ title: String, icon: String, perform: @escaping () -> Void) -> some View {
        let button = Button(action: perform) {
            Label(title, systemImage: icon)
                .font(.body.weight(.semibold))
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, minHeight: 44)
        }
        .controlSize(.large)
        return Group {
            if #available(iOS 26.0, *) {
                button.buttonStyle(.glass)
            } else {
                button.buttonStyle(.bordered)
            }
        }
    }

    private func apply(_ time: Date) {
        let parts = calendar.dateComponents([.hour, .minute], from: time)
        if alarms.adjustNext(kind: kind, minutes: (parts.hour ?? 0) * 60 + (parts.minute ?? 0)) {
            dismiss()
        } else if let original, calendar.isDate(original, inSameDayAs: Date()) {
            failure = "这个时间已经过了，请选稍后的时间。"
        } else {
            failure = "闹钟正在更新，请稍后再试。"
        }
    }
}
