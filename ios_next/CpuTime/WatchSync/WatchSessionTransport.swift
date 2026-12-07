#if canImport(WatchConnectivity)
import CryptoKit
import Foundation
import WatchConnectivity

@MainActor
final class WatchSessionTransport: NSObject, ScheduleTransport, WCSessionDelegate {
    private let session: WCSession?
    private var receiptDeduplicator = ScheduleReceiptDeduplicator()
    nonisolated let pendingOperations = SchedulePendingOperations()
    var retainedSnapshotID: (() -> String?)?
    var onConnectionChange: (() -> Void)?
    var onSnapshot: ((Data) throws -> ScheduleEnvelope)?
    var onRefreshRequest: (() -> Void)?
    var onAcknowledgement: ((String, Date) -> Void)?
    var onError: ((ScheduleFailure) -> Void)?
    var onClear: (() -> Void)?
    /// 日程. Watch: the phone's list arrived. Phone: a tick made on the watch arrived.
    var onAgenda: ((Data) -> Void)?
    var onAgendaTick: ((_ itemID: String, _ date: String, _ done: Bool) -> Void)?

    init(session: WCSession? = WCSession.isSupported() ? .default : nil) {
        self.session = session
        super.init()
    }

    var connection: ScheduleConnection {
        guard let session else { return ScheduleConnection() }
        #if os(iOS)
        return ScheduleConnection(activated: session.activationState == .activated,
                                  paired: session.isPaired, installed: session.isWatchAppInstalled,
                                  reachable: session.isReachable)
        #else
        // watchOS has no isPaired property. A companion session represents its paired iPhone.
        return ScheduleConnection(activated: session.activationState == .activated,
                                  paired: session.activationState == .activated,
                                  installed: session.isCompanionAppInstalled, reachable: session.isReachable)
        #endif
    }

    func activate() {
        guard let session else { onError?(.notPaired); return }
        session.delegate = self
        session.activate()
    }

    func updateSnapshot(_ data: Data) throws {
        guard let session, connection.activated else { throw ScheduleFailure.notActivated }
        guard connection.paired else { throw ScheduleFailure.notPaired }
        guard connection.installed else { throw ScheduleFailure.notInstalled }
        guard data.count <= ScheduleEnvelope.maximumBytes else { throw ScheduleFailure.invalidData }
        try send(snapshot: data, status: nil, through: session)
    }

    func updateStatus(_ failure: ScheduleFailure, snapshot: Data?) throws {
        guard let session, connection.activated else { throw ScheduleFailure.notActivated }
        try send(snapshot: snapshot, status: failure, through: session)
    }

    /// A snapshot that fits rides in the application context, which the system
    /// keeps for a Watch that is away. A larger one is announced there by
    /// fingerprint and follows as a file.
    private func send(snapshot: Data?, status: ScheduleFailure?, through session: WCSession) throws {
        var context: [String: Any] = [ScheduleWireProtocol.Key.schemaVersion: ScheduleWireProtocol.schemaVersion]
        if let status { context[ScheduleWireProtocol.Key.status] = status.rawValue }
        var fileID: String?
        if let snapshot, snapshot.count <= ScheduleEnvelope.contextBytes {
            context[ScheduleWireProtocol.Key.schedule] = snapshot
        } else if let snapshot {
            let id = SHA256.hash(data: snapshot).map { String(format: "%02x", $0) }.joined()
            context[ScheduleWireProtocol.Key.snapshotID] = id
            // A Watch app from before file transfers reads only the context:
            // it gets the weekly pattern, as it always has, when that fits.
            if let legacy = try? ScheduleEnvelope.decode(snapshot).legacy().encoded(),
               legacy.count <= ScheduleEnvelope.legacyMaximumBytes {
                context[ScheduleWireProtocol.Key.schedule] = legacy
            }
            fileID = id
        }
        do {
            try session.updateApplicationContext(context)
            try transferFile(snapshot, id: fileID, through: session)
        }
        catch { throw ScheduleFailure.syncFailed }
    }

    private func transferFile(_ snapshot: Data?, id: String?, through session: WCSession) throws {
        #if os(iOS)
        // A file still queued for an older snapshot would only be thrown away on arrival.
        for transfer in session.outstandingFileTransfers
        where transfer.file.metadata?[ScheduleWireProtocol.Key.snapshotID] as? String != id {
            transfer.cancel()
            try? FileManager.default.removeItem(at: transfer.file.fileURL)
        }
        fileSnapshotID = id
        guard let snapshot, let id, !session.outstandingFileTransfers.contains(where: {
            $0.file.metadata?[ScheduleWireProtocol.Key.snapshotID] as? String == id
        }) else { return }
        let url = FileManager.default.temporaryDirectory.appendingPathComponent("watch-schedule-\(UUID().uuidString).json")
        try snapshot.write(to: url, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
        session.transferFile(url, metadata: [
            ScheduleWireProtocol.Key.schemaVersion: ScheduleWireProtocol.schemaVersion,
            ScheduleWireProtocol.Key.snapshotID: id,
        ])
        #endif
    }

    #if os(iOS)
    /// The snapshot last sent as a file; only its transfer failing is worth reporting.
    private var fileSnapshotID: String?
    #endif

    /// Hands a delegate callback's work to the main actor, counted from before
    /// the hop until it is done, so a background wake is not ended in between.
    nonisolated private func enqueue(_ work: @escaping @MainActor (WatchSessionTransport) -> Void) {
        pendingOperations.enter()
        Task { @MainActor [weak self, pendingOperations] in
            defer { pendingOperations.leave() }
            guard let self else { return }
            work(self)
        }
    }

    func requestRefresh(completion: @escaping (Result<Void, ScheduleFailure>) -> Void) {
        guard let session, connection.activated else { completion(.failure(.notActivated)); return }
        guard connection.installed else { completion(.failure(.notInstalled)); return }
        guard connection.reachable else { completion(.failure(.unavailable)); return }
        session.sendMessage([
            ScheduleWireProtocol.Key.schemaVersion: ScheduleWireProtocol.schemaVersion,
            ScheduleWireProtocol.Key.messageType: ScheduleWireProtocol.MessageType.refresh,
        ], replyHandler: { reply in
            let accepted = reply[ScheduleWireProtocol.Key.accepted] as? Bool == true
            Task { @MainActor in completion(accepted ? .success(()) : .failure(.syncFailed)) }
        }, errorHandler: { _ in
            Task { @MainActor in completion(.failure(.syncFailed)) }
        })
    }

    /// 日程 travel apart from the timetable's application context, which is replaced whole on
    /// every update: they are queued transfers, delivered in order whenever the other side is
    /// next around. A list still waiting is dropped when a newer one is sent.
    func sendAgenda(_ data: Data) {
        guard let session, connection.activated, connection.installed else { return }
        for transfer in session.outstandingUserInfoTransfers
        where transfer.userInfo[ScheduleWireProtocol.Key.messageType] as? String == ScheduleWireProtocol.MessageType.agendaList {
            transfer.cancel()
        }
        session.transferUserInfo([
            ScheduleWireProtocol.Key.schemaVersion: ScheduleWireProtocol.schemaVersion,
            ScheduleWireProtocol.Key.messageType: ScheduleWireProtocol.MessageType.agendaList,
            ScheduleWireProtocol.Key.agenda: data,
        ])
    }

    func sendAgendaTick(itemID: String, date: String, done: Bool) {
        guard let session, connection.activated else { return }
        session.transferUserInfo([
            ScheduleWireProtocol.Key.schemaVersion: ScheduleWireProtocol.schemaVersion,
            ScheduleWireProtocol.Key.messageType: ScheduleWireProtocol.MessageType.agendaTick,
            ScheduleWireProtocol.Key.itemID: itemID,
            ScheduleWireProtocol.Key.date: date,
            ScheduleWireProtocol.Key.done: done,
        ])
    }

    private func receiveUserInfo(_ info: [String: Any]) {
        guard info[ScheduleWireProtocol.Key.schemaVersion] as? Int == ScheduleWireProtocol.schemaVersion else { return }
        switch info[ScheduleWireProtocol.Key.messageType] as? String {
        case ScheduleWireProtocol.MessageType.agendaList:
            if let data = info[ScheduleWireProtocol.Key.agenda] as? Data { onAgenda?(data) }
        case ScheduleWireProtocol.MessageType.agendaTick:
            guard let itemID = info[ScheduleWireProtocol.Key.itemID] as? String, !itemID.isEmpty, itemID.count <= 128,
                  let date = info[ScheduleWireProtocol.Key.date] as? String, date.count <= 10,
                  let done = info[ScheduleWireProtocol.Key.done] as? Bool else { return }
            onAgendaTick?(itemID, date, done)
        default:
            break
        }
    }

    nonisolated func session(_ session: WCSession, didReceiveUserInfo userInfo: [String: Any] = [:]) {
        // Only plist values cross to the main actor.
        let type = userInfo[ScheduleWireProtocol.Key.messageType] as? String
        let version = userInfo[ScheduleWireProtocol.Key.schemaVersion] as? Int
        let agenda = userInfo[ScheduleWireProtocol.Key.agenda] as? Data
        let itemID = userInfo[ScheduleWireProtocol.Key.itemID] as? String
        let date = userInfo[ScheduleWireProtocol.Key.date] as? String
        let done = userInfo[ScheduleWireProtocol.Key.done] as? Bool
        enqueue { transport in
            var info: [String: Any] = [:]
            info[ScheduleWireProtocol.Key.messageType] = type
            info[ScheduleWireProtocol.Key.schemaVersion] = version
            info[ScheduleWireProtocol.Key.agenda] = agenda
            info[ScheduleWireProtocol.Key.itemID] = itemID
            info[ScheduleWireProtocol.Key.date] = date
            info[ScheduleWireProtocol.Key.done] = done
            transport.receiveUserInfo(info)
        }
    }

    private func receive(_ context: [String: Any]) {
        #if os(watchOS)
        guard !context.isEmpty else { return }
        guard context[ScheduleWireProtocol.Key.schemaVersion] as? Int == ScheduleWireProtocol.schemaVersion else {
            onError?(.unsupportedVersion)
            return
        }
        let status = (context[ScheduleWireProtocol.Key.status] as? String).flatMap(ScheduleFailure.init(rawValue:))
        if let expected = context[ScheduleWireProtocol.Key.snapshotID] as? String {
            // The whole snapshot travels as a file; what the context holds
            // beside its fingerprint is the copy for older Watch apps. Use
            // that copy only to have something to show before the file lands.
            let retained = retainedSnapshotID?()
            if retained == expected {
                do { try sendReceipt(expected) } catch { onError?(.syncFailed); return }
            }
            if retained != nil || context[ScheduleWireProtocol.Key.schedule] == nil {
                if let status { onError?(status) }
                return
            }
        }
        guard let data = context[ScheduleWireProtocol.Key.schedule] as? Data else {
            if status == .loginRequired { onClear?() }
            onError?(status ?? .invalidData)
            return
        }
        receiveSnapshot(data, status: status)
        #else
        guard context[ScheduleWireProtocol.Key.schemaVersion] as? Int == ScheduleWireProtocol.schemaVersion,
              context[ScheduleWireProtocol.Key.messageType] as? String == ScheduleWireProtocol.MessageType.receipt,
              let fingerprint = context[ScheduleWireProtocol.Key.snapshotID] as? String, fingerprint.count == 64,
              let time = context[ScheduleWireProtocol.Key.receivedAt] as? Double, time.isFinite else { return }
        onAcknowledgement?(fingerprint, Date(timeIntervalSince1970: time))
        #endif
    }

    #if os(watchOS)
    /// Validates and saves a snapshot, from the context or from a file, then
    /// tells the phone which one this Watch now holds.
    private func receiveSnapshot(_ data: Data, status: ScheduleFailure?) {
        do {
            // Never acknowledge a delayed payload as retained if the repository
            // has already kept a newer snapshot.
            let snapshot = try onSnapshot?(data) ?? ScheduleEnvelope.decode(data)
            try sendReceipt(try snapshot.fingerprint())
            if let status { onError?(status) }
        } catch { onError?(error as? ScheduleFailure ?? .syncFailed) }
    }

    private func sendReceipt(_ fingerprint: String) throws {
        guard receiptDeduplicator.shouldSend(fingerprint) else { return }
        // The reverse application context persists the receipt while the phone is offline.
        try session?.updateApplicationContext([
            ScheduleWireProtocol.Key.schemaVersion: ScheduleWireProtocol.schemaVersion,
            ScheduleWireProtocol.Key.messageType: ScheduleWireProtocol.MessageType.receipt,
            ScheduleWireProtocol.Key.snapshotID: fingerprint,
            ScheduleWireProtocol.Key.receivedAt: Date.now.timeIntervalSince1970,
        ])
        receiptDeduplicator.markSent(fingerprint)
    }
    #endif

    nonisolated func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {
        let failed = error != nil
        enqueue { transport in
            if failed { transport.onError?(.syncFailed) }
            else { transport.receive(transport.session?.receivedApplicationContext ?? [:]) }
            transport.onConnectionChange?()
        }
    }

    nonisolated func session(_ session: WCSession, didReceiveApplicationContext applicationContext: [String: Any]) {
        enqueue { transport in transport.receive(applicationContext) }
    }

    nonisolated func session(_ session: WCSession, didReceive file: WCSessionFile) {
        #if os(watchOS)
        guard file.metadata?[ScheduleWireProtocol.Key.schemaVersion] as? Int == ScheduleWireProtocol.schemaVersion else {
            enqueue { transport in transport.onError?(.unsupportedVersion) }
            return
        }
        // WCSession deletes its temporary file as soon as this returns, so it is read here.
        guard let size = try? file.fileURL.resourceValues(forKeys: [.fileSizeKey]).fileSize,
              size <= ScheduleEnvelope.maximumBytes,
              let data = try? Data(contentsOf: file.fileURL) else {
            enqueue { transport in transport.onError?(.invalidData) }
            return
        }
        enqueue { transport in transport.receiveSnapshot(data, status: nil) }
        #endif
    }

    nonisolated func sessionReachabilityDidChange(_ session: WCSession) {
        Task { @MainActor [weak self] in self?.onConnectionChange?() }
    }

    nonisolated func session(_ session: WCSession, didReceiveMessage message: [String: Any], replyHandler: @escaping ([String: Any]) -> Void) {
        let valid = message[ScheduleWireProtocol.Key.schemaVersion] as? Int == ScheduleWireProtocol.schemaVersion
            && message[ScheduleWireProtocol.Key.messageType] as? String == ScheduleWireProtocol.MessageType.refresh
        #if os(iOS)
        replyHandler([ScheduleWireProtocol.Key.accepted: valid]) // Acknowledges the request, not completion of a network refresh.
        if valid { Task { @MainActor [weak self] in self?.onRefreshRequest?() } }
        #else
        replyHandler([ScheduleWireProtocol.Key.accepted: false])
        #endif
    }

    #if os(iOS)
    nonisolated func session(_ session: WCSession, didFinish fileTransfer: WCSessionFileTransfer, error: Error?) {
        let url = fileTransfer.file.fileURL
        let id = fileTransfer.file.metadata?[ScheduleWireProtocol.Key.snapshotID] as? String
        let failed = error != nil
        enqueue { transport in
            try? FileManager.default.removeItem(at: url)
            // A transfer cancelled for a newer snapshot ends with an error too.
            if failed, id == transport.fileSnapshotID { transport.onError?(.syncFailed) }
        }
    }

    nonisolated func sessionWatchStateDidChange(_ session: WCSession) {
        Task { @MainActor [weak self] in self?.onConnectionChange?() }
    }

    nonisolated func sessionDidBecomeInactive(_ session: WCSession) {
        Task { @MainActor [weak self] in self?.onConnectionChange?() }
    }

    nonisolated func sessionDidDeactivate(_ session: WCSession) {
        Task { @MainActor [weak self] in self?.activate() }
    }
    #endif
}
#endif
