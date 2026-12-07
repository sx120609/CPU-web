import Foundation

// The host-side controller regression uses this small ActivityKit boundary.
// Like the actual API, update/end take effect when called: their timestamp
// orders events and does not defer execution until that time.
public protocol ActivityAttributes: Codable {
    associatedtype ContentState: Codable & Hashable
}

public struct ActivityContent<State> {
    public let state: State
    public let staleDate: Date?
    public let relevanceScore: Double
    public init(state: State, staleDate: Date?, relevanceScore: Double = 0) {
        self.state = state
        self.staleDate = staleDate
        self.relevanceScore = relevanceScore
    }
}

public enum ActivityStyle { case standard, transient }

public struct LocalizedStringResource: ExpressibleByStringLiteral {
    public let value: String
    public init(stringLiteral value: String) { self.value = value }
}

public struct AlertConfiguration {
    public let title: LocalizedStringResource
    public let body: LocalizedStringResource
    public init(title: LocalizedStringResource, body: LocalizedStringResource, sound: AlertSound) {
        self.title = title
        self.body = body
    }
    public struct AlertSound {
        public static let `default` = AlertSound()
        public init() {}
    }
}

public enum ActivityState { case pending, active, stale, ended, dismissed }
public enum ActivityUIDismissalPolicy { case immediate }
public enum PushType {
    case token
    case channel(String)
}

// The controller reads the registry and makes its requests off the main actor,
// as it does with the actual API, so the registry is guarded by a lock.
public enum TestActivityKit {
    public static var activitiesEnabled = true
    public static var failNextRequest = false
    public static var maximumActivities = Int.max
    public static var events: [String] = []
    fileprivate static let lock = NSRecursiveLock()
    fileprivate static var activities: [AnyObject] = []
}

public struct ActivityAuthorizationInfo {
    public init() {}
    public var areActivitiesEnabled: Bool { TestActivityKit.activitiesEnabled }
}

public final class Activity<Attributes: ActivityAttributes> {
    public let id = UUID().uuidString
    public let attributes: Attributes
    public private(set) var content: ActivityContent<Attributes.ContentState>
    public private(set) var activityState: ActivityState = .active
    public private(set) var scheduledStart: Date?
    public private(set) var scheduledAlert: AlertConfiguration?
    public private(set) var requestedPushType: PushType?
    private var observers: [AsyncStream<ActivityState>.Continuation] = []

    public static var pushToStartToken: Data? { Data(repeating: 0xab, count: 32) }
    public static var pushToStartTokenUpdates: AsyncStream<Data> { AsyncStream { $0.finish() } }

    public static var activities: [Activity<Attributes>] {
        TestActivityKit.lock.lock(); defer { TestActivityKit.lock.unlock() }
        return TestActivityKit.activities.compactMap { $0 as? Activity<Attributes> }
    }

    /// The state when the observation starts, then each change.
    public var activityStateUpdates: AsyncStream<ActivityState> {
        AsyncStream { continuation in
            TestActivityKit.lock.lock(); defer { TestActivityKit.lock.unlock() }
            continuation.yield(activityState)
            observers.append(continuation)
        }
    }

    private func set(_ state: ActivityState) {
        TestActivityKit.lock.lock(); defer { TestActivityKit.lock.unlock() }
        activityState = state
        for observer in observers { observer.yield(state) }
    }

    private init(attributes: Attributes, content: ActivityContent<Attributes.ContentState>) {
        self.attributes = attributes
        self.content = content
    }

    public static func request(
        attributes: Attributes,
        content: ActivityContent<Attributes.ContentState>,
        pushType: PushType?
    ) throws -> Activity<Attributes> {
        TestActivityKit.lock.lock(); defer { TestActivityKit.lock.unlock() }
        if activities.filter({ $0.activityState != .ended && $0.activityState != .dismissed }).count >= TestActivityKit.maximumActivities {
            throw NSError(domain: "ActivityKit.capacity", code: 1)
        }
        if TestActivityKit.failNextRequest {
            TestActivityKit.failNextRequest = false
            throw NSError(domain: "ActivityKit", code: 1)
        }
        let activity = Activity(attributes: attributes, content: content)
        activity.requestedPushType = pushType
        TestActivityKit.activities.append(activity)
        TestActivityKit.events.append("request")
        return activity
    }

    public static func request(
        attributes: Attributes,
        content: ActivityContent<Attributes.ContentState>,
        pushType: PushType?,
        style: ActivityStyle,
        alertConfiguration: AlertConfiguration,
        start: Date
    ) throws -> Activity<Attributes> {
        TestActivityKit.lock.lock(); defer { TestActivityKit.lock.unlock() }
        let activity = try request(attributes: attributes, content: content, pushType: pushType)
        activity.activityState = .pending
        activity.scheduledStart = start
        activity.scheduledAlert = alertConfiguration
        return activity
    }

    public func testSetState(_ state: ActivityState) { set(state) }

    /// Swiped away while the app was not looking: dismissed, and no longer listed.
    public func testSwipeAway() {
        TestActivityKit.lock.lock(); defer { TestActivityKit.lock.unlock() }
        set(.dismissed)
        TestActivityKit.activities.removeAll { $0 === self }
    }

    public func update(_ content: ActivityContent<Attributes.ContentState>) async {
        TestActivityKit.lock.withLock {
            self.content = content
            TestActivityKit.events.append("update")
        }
    }

    public func update(_ content: ActivityContent<Attributes.ContentState>, timestamp: Date) async {
        await update(content)
    }

    public func end(_ content: ActivityContent<Attributes.ContentState>?, dismissalPolicy: ActivityUIDismissalPolicy) async {
        TestActivityKit.lock.withLock {
            if let content { self.content = content }
            set(.ended)
            TestActivityKit.events.append("end")
        }
    }

    public func end(_ content: ActivityContent<Attributes.ContentState>?, dismissalPolicy: ActivityUIDismissalPolicy, timestamp: Date) async {
        await end(content, dismissalPolicy: dismissalPolicy)
    }
}
