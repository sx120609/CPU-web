import Combine
import UIKit

/// Asks what to do after a class's Live Activity was swiped away while the
/// class was still due on screen: bring it back, leave this class alone, or
/// switch Live Activities off. Until answered the activity stays away
/// (`NativeLiveActivityController.dismissalPrompt`).
///
/// The alert shows over whatever is on screen, like `AppUpdatePrompt`, and
/// waits behind another alert or a transition instead of replacing it.
@available(iOS 17.0, *)
final class LiveActivityDismissalPrompt {
    static let shared = LiveActivityDismissalPrompt()

    private var subscription: AnyCancellable?
    private var observer: NSObjectProtocol?
    private var retry: Task<Void, Never>?
    /// The alert on screen and the occurrence it asks about.
    private weak var alert: UIAlertController?
    private var presented: String?

    func start() {
        guard subscription == nil else { return }
        // A published value is sent before it is stored: use the one that is sent.
        subscription = NativeLiveActivityController.shared.$dismissalPrompt
            .removeDuplicates()
            .sink { [weak self] prompt in self?.update(prompt) }
        observer = NotificationCenter.default.addObserver(
            forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main
        ) { _ in
            Task { @MainActor in
                LiveActivityDismissalPrompt.shared.update(NativeLiveActivityController.shared.dismissalPrompt)
            }
        }
    }

    private func update(_ prompt: NativeLiveActivityController.DismissalPrompt?) {
        retry?.cancel()
        retry = nil
        // Taken down along with the page under it, unanswered: it can be asked again.
        if presented != nil, alert == nil { presented = nil }
        // The class ended or was answered elsewhere: the question goes with it.
        if presented != nil, presented != prompt?.id {
            alert?.dismiss(animated: true)
            alert = nil
            presented = nil
        }
        guard let prompt, presented == nil else { return }
        guard UIApplication.shared.applicationState == .active, let presenter = AppUpdatePrompt.topViewController() else {
            // Another alert is up or the app is not on screen yet: look again shortly.
            retry = Task { @MainActor [weak self] in
                do { try await Task.sleep(for: .seconds(1)) } catch { return }
                self?.update(NativeLiveActivityController.shared.dismissalPrompt)
            }
            return
        }
        let id = prompt.id
        let alert = UIAlertController(
            title: "实时活动似乎被关闭了",
            message: "关闭实时活动会停止课程和日程提醒，可在设置中重新开启。",
            preferredStyle: .alert
        )
        // Each answer is bound to the class that was asked about, not to a later one.
        func answer(_ decision: NativeLiveActivityController.DismissalDecision) -> (UIAlertAction) -> Void {
            { [weak self] _ in
                self?.presented = nil
                NativeLiveActivityController.shared.answerDismissal(id, decision)
            }
        }
        alert.addAction(UIAlertAction(title: "继续提醒", style: .default, handler: answer(.resume)))
        alert.addAction(UIAlertAction(title: "本次课程不再提醒", style: .cancel, handler: answer(.skip)))
        alert.addAction(UIAlertAction(title: "关闭实时活动", style: .destructive, handler: answer(.disable)))
        presenter.present(alert, animated: true)
        self.alert = alert
        presented = id
    }
}
