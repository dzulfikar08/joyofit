// Port of DisconnectLog.kt: the last links that ended on their own or never opened, kept apart from the rolling log of the support report
// and across restarts (UserDefaults suite `joyofit_disconnects`). iOS adds one kind Android does not need: the process ended while the link
// was up (iOS stopped a suspended app for memory, a crash, a swipe up in the app switcher). Nothing in the process sees that happen, so the
// open link leaves a marker and the next launch turns a marker that was never cleared into a row. Pure logic (Foundation only).
import Foundation
#if canImport(HuaweiProtocol)
import HuaweiProtocol
#endif

public final class DisconnectLog: @unchecked Sendable {
    public enum Kind: String, Sendable {
        /// A link that had been established, then ended by itself (the watch, iOS or the radio closed it).
        case dropped
        /// A connect attempt that never reached the connected state.
        case failed
        /// JoyoFit's process ended while the link was up; found at the next launch.
        case ended

        var label: String {
            switch self {
            case .dropped: return "link lost"
            case .failed: return "connect failed"
            case .ended: return "app stopped while connected"
            }
        }
    }

    /// One row. `atMs` is when it happened first and `lastAtMs` when it happened last: an attempt that fails the same way again and again (the
    /// background reconnect) is one row with a `count`, so a failing loop cannot push out the drop that started it.
    public struct Entry: Equatable, Sendable {
        public var atMs: Int64
        public var lastAtMs: Int64
        public var kind: Kind
        /// How long the link had held before it ended; nil for a failed attempt.
        public var heldMs: Int64?
        public var count: Int
        /// What the phone was doing (`phoneState`); empty when nothing stood out.
        public var phone: String
        public var reason: String
    }

    public static let capacity = 30
    public static let suiteName = "joyofit_disconnects"
    static let maxReason = 240

    private enum Key {
        static let entries = "entries"
        static let openSince = "open_since_ms"
        static let aliveAt = "alive_at_ms"
    }

    private let defaults: UserDefaults
    private let capacity: Int
    private let lock = NSLock()

    public init(defaults: UserDefaults? = nil, capacity: Int = DisconnectLog.capacity) {
        self.defaults = defaults ?? UserDefaults(suiteName: DisconnectLog.suiteName) ?? .standard
        self.capacity = capacity
    }

    /// Appends a row, or counts one more on the last row when it is the same failed attempt. Oldest rows go past the capacity.
    public func record(kind: Kind, heldMs: Int64?, phone: String, reason: String, atMs: Int64 = DisconnectLog.nowMs()) {
        let text = DisconnectLog.clean(reason)
        lock.lock()
        defer { lock.unlock() }
        var rows = read()
        if kind == .failed, var last = rows.last, last.kind == .failed, last.reason == text {
            last.lastAtMs = atMs
            last.count += 1
            last.phone = phone
            rows[rows.count - 1] = last
        } else {
            rows.append(Entry(atMs: atMs, lastAtMs: atMs, kind: kind, heldMs: heldMs, count: 1, phone: phone, reason: text))
        }
        if rows.count > capacity { rows.removeFirst(rows.count - capacity) }
        defaults.set(rows.map(DisconnectLog.encode).joined(separator: "\n"), forKey: Key.entries)
    }

    /// Oldest first.
    public func entries() -> [Entry] {
        lock.lock()
        defer { lock.unlock() }
        return read()
    }

    private func read() -> [Entry] {
        (defaults.string(forKey: Key.entries) ?? "").split(separator: "\n").compactMap { DisconnectLog.decode(String($0)) }
    }

    // MARK: the open-link marker

    /// The link is up: if the process ends before `linkClosed`, the next launch records it.
    public func linkOpened(atMs: Int64 = DisconnectLog.nowMs()) {
        lock.lock()
        defer { lock.unlock() }
        defaults.set(NSNumber(value: atMs), forKey: Key.openSince)
        defaults.set(NSNumber(value: atMs), forKey: Key.aliveAt)
    }

    /// The process still holds the link (after a sync): the row of an ended process says when it was last seen alive.
    public func linkAlive(atMs: Int64 = DisconnectLog.nowMs()) {
        lock.lock()
        defer { lock.unlock() }
        guard defaults.object(forKey: Key.openSince) != nil else { return }
        defaults.set(NSNumber(value: atMs), forKey: Key.aliveAt)
    }

    /// The link ended in this process (a drop, already recorded, or a disconnect the user asked for).
    public func linkClosed() {
        lock.lock()
        defer { lock.unlock() }
        defaults.removeObject(forKey: Key.openSince)
        defaults.removeObject(forKey: Key.aliveAt)
    }

    /// At launch: a marker left by an earlier process means it ended with the link up. Records that row (at the last time it was seen alive)
    /// and clears the marker; returns whether it did.
    @discardableResult
    public func recoverUnclosed(nowMs: Int64 = DisconnectLog.nowMs()) -> Bool {
        let marker: (Int64, Int64)? = {
            lock.lock()
            defer { lock.unlock() }
            guard let open = (defaults.object(forKey: Key.openSince) as? NSNumber)?.int64Value else { return nil }
            let alive = (defaults.object(forKey: Key.aliveAt) as? NSNumber)?.int64Value ?? open
            defaults.removeObject(forKey: Key.openSince)
            defaults.removeObject(forKey: Key.aliveAt)
            return (open, alive)
        }()
        guard let (open, alive) = marker else { return false }
        record(
            kind: .ended,
            heldMs: max(0, alive - open),
            phone: "",
            reason: "JoyoFit was not running when it opened again (iOS ended the app, it crashed, or it was swiped away); "
                + "last seen with the link up at this time, opened again \(max(0, nowMs - alive) / 60_000) min later",
            atMs: alive
        )
        return true
    }

    // MARK: format

    public static func nowMs() -> Int64 { Int64(Date().timeIntervalSince1970 * 1000) }

    /// A reason is one line of plain text: the storage format and the report both rely on it.
    static func clean(_ reason: String) -> String {
        let flat = reason.split(whereSeparator: { $0.isWhitespace || $0.isNewline }).joined(separator: " ")
        return flat.count > maxReason ? String(flat.prefix(maxReason - 3)) + "..." : flat
    }

    static func encode(_ e: Entry) -> String {
        [
            String(e.atMs), String(e.lastAtMs), e.kind.rawValue, e.heldMs.map(String.init) ?? "-", String(e.count),
            e.phone.isEmpty ? "-" : e.phone, e.reason,
        ].joined(separator: "\t")
    }

    /// Nil for a row that is not in this format (an older or damaged one): it is dropped rather than failing the report.
    static func decode(_ line: String) -> Entry? {
        let parts = line.split(separator: "\t", maxSplits: 6, omittingEmptySubsequences: false).map(String.init)
        guard parts.count == 7, let atMs = Int64(parts[0]), let lastAtMs = Int64(parts[1]), let kind = Kind(rawValue: parts[2]),
            let count = Int(parts[4])
        else { return nil }
        return Entry(
            atMs: atMs, lastAtMs: lastAtMs, kind: kind, heldMs: Int64(parts[3]), count: count, phone: parts[5] == "-" ? "" : parts[5],
            reason: parts[6]
        )
    }

    /// `app in background, Low Power Mode, Bluetooth off`: what the phone was doing when a row was recorded.
    public static func phoneState(background: Bool, lowPower: Bool, bluetoothOn: Bool) -> String {
        [background ? "app in background" : nil, lowPower ? "Low Power Mode" : nil, bluetoothOn ? nil : "Bluetooth off"]
            .compactMap { $0 }.joined(separator: ", ")
    }

    /// The report lines, oldest first: when, what, how long it had held, what the phone was doing and why. `stamp` formats a time (the report
    /// uses the phone's zone); a row repeated `count` times says so and when it last happened.
    public static func lines(_ entries: [Entry], stamp: (Int64) -> String) -> [String] {
        if entries.isEmpty { return ["Disconnects: none recorded"] }
        var out = ["Disconnects (last \(entries.count), kept across restarts, oldest first):"]
        for e in entries {
            let repeatText = e.count > 1 ? ", \(e.count) times until \(stamp(e.lastAtMs))" : ""
            let held = e.heldMs.map { ", held \(duration($0))" } ?? ""
            let phone = e.phone.isEmpty ? "" : " [\(e.phone)]"
            out.append("  \(stamp(e.atMs)) \(e.kind.label)\(repeatText)\(held)\(phone): \(e.reason)")
        }
        return out
    }

    static func duration(_ ms: Int64) -> String {
        let seconds = ms / 1000
        if seconds < 120 { return "\(seconds) s" }
        if seconds < 2 * 3600 { return "\(seconds / 60) min" }
        return "\(seconds / 3600) h \(seconds % 3600 / 60) min"
    }
}
