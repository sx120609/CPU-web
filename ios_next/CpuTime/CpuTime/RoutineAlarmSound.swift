import AVFoundation
import Combine
import Foundation

/// 上课闹钟's own ringtone: a file the user picked, kept on this device only.
nonisolated struct RoutineAlarmSound: Codable, Equatable, Sendable {
    /// The name the system finds it by in Library/Sounds.
    let fileName: String
    /// The picked file's name, shown as 当前铃声.
    let displayName: String

    var isValid: Bool {
        fileName.hasPrefix("routine-alarm-") && fileName.hasSuffix(".caf") &&
            UUID(uuidString: String(fileName.dropFirst("routine-alarm-".count).dropLast(4))) != nil &&
            !displayName.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }
}

/// Library/Sounds is where the system looks up an alarm's sound by name.
nonisolated struct RoutineAlarmSoundStore: Sendable {
    /// The system plays an alert sound for at most 30 seconds.
    static let maximumDuration: TimeInterval = 29
    let directory: URL

    init(directory: URL = FileManager.default.urls(for: .libraryDirectory, in: .userDomainMask)[0]
        .appendingPathComponent("Sounds", isDirectory: true)) {
        self.directory = directory
    }

    func url(for sound: RoutineAlarmSound) -> URL {
        directory.appendingPathComponent(sound.fileName)
    }

    /// Copies the first 29 seconds of `source` in as 16-bit PCM, which the system always plays.
    func importSound(from source: URL) throws -> RoutineAlarmSound {
        let accessed = source.startAccessingSecurityScopedResource()
        defer { if accessed { source.stopAccessingSecurityScopedResource() } }
        let name = source.deletingPathExtension().lastPathComponent.trimmingCharacters(in: .whitespacesAndNewlines)
        let sound = RoutineAlarmSound(fileName: "routine-alarm-\(UUID().uuidString).caf",
                                      displayName: name.isEmpty ? "自定义铃声" : name)
        let destination = url(for: sound)
        do {
            try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
            try convert(source: source, destination: destination)
            // An alarm may ring after a restart, before the phone is first unlocked.
            try FileManager.default.setAttributes([.protectionKey: FileProtectionType.none],
                                                  ofItemAtPath: destination.path)
            return sound
        } catch {
            try? FileManager.default.removeItem(at: destination)
            throw ImportError.invalidAudio
        }
    }

    /// Removes the ringtones no alarm uses any more. Other files in the folder are left alone.
    func removeUnusedSounds(keeping fileNames: Set<String>) {
        guard let files = try? FileManager.default.contentsOfDirectory(at: directory,
                                                                       includingPropertiesForKeys: nil) else { return }
        for file in files where !fileNames.contains(file.lastPathComponent) {
            let sound = RoutineAlarmSound(fileName: file.lastPathComponent, displayName: "铃声")
            if sound.isValid { try? FileManager.default.removeItem(at: file) }
        }
    }

    private func convert(source: URL, destination: URL) throws {
        let input = try AVAudioFile(forReading: source)
        let format = input.processingFormat
        guard input.length > 0, format.sampleRate.isFinite, format.sampleRate > 0,
              (1...2).contains(format.channelCount) else { throw ImportError.invalidAudio }
        let settings: [String: Any] = [
            AVFormatIDKey: kAudioFormatLinearPCM,
            AVSampleRateKey: format.sampleRate,
            AVNumberOfChannelsKey: format.channelCount,
            AVLinearPCMBitDepthKey: 16,
            AVLinearPCMIsFloatKey: false,
            AVLinearPCMIsBigEndianKey: false
        ]
        let output = try AVAudioFile(forWriting: destination, settings: settings,
                                     commonFormat: format.commonFormat, interleaved: format.isInterleaved)
        guard let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: 4096) else {
            throw ImportError.invalidAudio
        }
        var remaining = min(input.length, AVAudioFramePosition(format.sampleRate * Self.maximumDuration))
        while remaining > 0 {
            try input.read(into: buffer, frameCount: AVAudioFrameCount(min(remaining, 4096)))
            guard buffer.frameLength > 0 else { throw ImportError.invalidAudio }
            try output.write(from: buffer)
            remaining -= AVAudioFramePosition(buffer.frameLength)
        }
    }

    nonisolated enum ImportError: LocalizedError {
        case invalidAudio

        var errorDescription: String? { "无法导入这段音频，请选择可播放的 MP3、M4A、WAV 或 CAF 文件。" }
    }
}

/// 试听铃声 in 闹钟设置.
@MainActor
final class RoutineAlarmSoundPreview: NSObject, ObservableObject, AVAudioPlayerDelegate {
    @Published private(set) var isPlaying = false
    private var player: AVAudioPlayer?

    func play(_ sound: RoutineAlarmSound) throws {
        player?.stop()
        do {
            let session = AVAudioSession.sharedInstance()
            try session.setCategory(.playback, mode: .default, options: .duckOthers)
            try session.setActive(true)
            let player = try AVAudioPlayer(contentsOf: RoutineAlarmSoundStore().url(for: sound))
            player.delegate = self
            self.player = player
            guard player.play() else { throw RoutineAlarmSoundStore.ImportError.invalidAudio }
            isPlaying = true
        } catch {
            end()
            throw error
        }
    }

    func stop() {
        // Nothing was played: leave the audio session, and whatever else is playing, alone.
        guard player != nil else { return }
        end()
    }

    private func end() {
        player?.stop()
        player = nil
        isPlaying = false
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }

    nonisolated func audioPlayerDidFinishPlaying(_ player: AVAudioPlayer, successfully flag: Bool) {
        Task { @MainActor [weak self] in
            if self?.player === player { self?.stop() }
        }
    }
}
