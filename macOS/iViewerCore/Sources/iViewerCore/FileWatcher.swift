import CoreServices
import CryptoKit
import Foundation

public final class FileWatcher {
    public enum Change: Equatable { case modified, deletedOrRenamed }
    private final class StreamContext { weak var watcher: FileWatcher? }
    private let url: URL
    private let changed: (Change) -> Void
    private let queue = DispatchQueue(label: "iViewer.FileWatcher", qos: .utility)
    private let queueKey = DispatchSpecificKey<Bool>()
    private let context = StreamContext()
    private var directorySource: DispatchSourceFileSystemObject?
    private var stream: FSEventStreamRef?
    private var fallback: DispatchSourceTimer?
    private var pending: DispatchWorkItem?
    private var digest: SHA256.Digest?
    private var stopped = false

    // Callbacks run on the watcher's serial queue. A caller can stop from inside a callback.
    public init(url: URL, onChange: @escaping (Change) -> Void) throws {
        self.url = url.deletingLastPathComponent().resolvingSymlinksInPath().appendingPathComponent(url.lastPathComponent)
        changed = onChange
        digest = try Self.hash(url)
        queue.setSpecific(key: queueKey, value: true)
        context.watcher = self
        queue.sync {
            let parent = self.url.deletingLastPathComponent().path
            let descriptor = open(parent, O_EVTONLY | O_CLOEXEC)
            if descriptor >= 0 {
                let source = DispatchSource.makeFileSystemObjectSource(fileDescriptor: descriptor, eventMask: [.write, .rename, .delete], queue: queue)
                source.setEventHandler { [weak self] in self?.schedule() }
                source.setCancelHandler { close(descriptor) }
                directorySource = source
                source.resume()
                startStream(parent: parent)
            }
            // Single-file grants and coalesced FSEvents can omit child writes. Poll metadata
            // only, then use the same debounced hash check as the native event sources.
            var lastStamp = Self.stamp(url)
            let timer = DispatchSource.makeTimerSource(queue: queue)
            timer.schedule(deadline: .now() + .milliseconds(350), repeating: .milliseconds(350), leeway: .milliseconds(30))
            timer.setEventHandler { [weak self] in
                let next = Self.stamp(url)
                if next != lastStamp { lastStamp = next; self?.schedule() }
            }
            fallback = timer
            timer.resume()
            schedule()
        }
    }

    private func startStream(parent: String) {
        var info = FSEventStreamContext(version: 0, info: Unmanaged.passUnretained(context).toOpaque(), retain: nil, release: nil, copyDescription: nil)
        let flags = kFSEventStreamCreateFlagFileEvents | kFSEventStreamCreateFlagNoDefer
        guard let created = FSEventStreamCreate(nil, { _, pointer, count, paths, flags, _ in
            guard let pointer, let watcher = Unmanaged<StreamContext>.fromOpaque(pointer).takeUnretainedValue().watcher else { return }
            let strings = paths.assumingMemoryBound(to: UnsafePointer<CChar>.self)
            for i in 0..<count where String(cString: strings[i]) == watcher.url.path || flags[i] & UInt32(kFSEventStreamEventFlagMustScanSubDirs) != 0 {
                watcher.schedule()
                break
            }
        }, &info, [parent] as CFArray, FSEventStreamEventId(kFSEventStreamEventIdSinceNow), 0.05, UInt32(flags)) else { return }
        FSEventStreamSetDispatchQueue(created, queue)
        if FSEventStreamStart(created) { stream = created }
        else { FSEventStreamInvalidate(created); FSEventStreamRelease(created) }
    }

    private static func stamp(_ url: URL) -> [Int64]? {
        var info = stat()
        guard stat(url.path, &info) == 0 else { return nil }
        return [Int64(bitPattern: info.st_ino), info.st_size, Int64(info.st_mtimespec.tv_sec), Int64(info.st_mtimespec.tv_nsec)]
    }

    private static func hash(_ url: URL) throws -> SHA256.Digest {
        let handle = try FileHandle(forReadingFrom: url)
        defer { try? handle.close() }
        var sha = SHA256()
        while let data = try handle.read(upToCount: 128 * 1024), !data.isEmpty { sha.update(data: data) }
        return sha.finalize()
    }

    private func schedule() {
        guard !stopped else { return }
        pending?.cancel()
        let work = DispatchWorkItem { [weak self] in self?.inspect() }
        pending = work
        queue.asyncAfter(deadline: .now() + .milliseconds(200), execute: work)
    }
    private func inspect() {
        guard !stopped else { return }
        do {
            let next = try Self.hash(url)
            guard next != digest else { return }
            digest = next
            changed(.modified)
        } catch let error as CocoaError where error.code == .fileReadNoSuchFile || error.code == .fileNoSuchFile {
            guard digest != nil else { return }
            digest = nil
            changed(.deletedOrRenamed)
        } catch { /* A transient read failure leaves the last known state intact. */ }
    }

    public func stop() {
        if DispatchQueue.getSpecific(key: queueKey) == true { tearDown() }
        else { queue.sync { tearDown() } }
    }
    private func tearDown() {
        guard !stopped else { return }
        stopped = true
        pending?.cancel()
        fallback?.cancel()
        directorySource?.cancel()
        if let stream {
            FSEventStreamStop(stream)
            FSEventStreamInvalidate(stream)
            FSEventStreamRelease(stream)
            self.stream = nil
        }
    }
    deinit { stop() }
}
