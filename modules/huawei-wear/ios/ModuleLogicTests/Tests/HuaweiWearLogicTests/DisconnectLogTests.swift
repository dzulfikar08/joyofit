import XCTest
@testable import HuaweiWearLogic

final class DisconnectLogTests: XCTestCase {
    private func stamp(_ ms: Int64) -> String { "t\(ms / 1000)" }

    func testRowsPersistAcrossInstancesOldestFirst() {
        let defaults = ephemeralDefaults()
        let log = DisconnectLog(defaults: defaults)
        log.record(kind: .dropped, heldMs: 90_000, phone: "app in background", reason: "Connection lost: peripheral disconnected", atMs: 1_000)
        log.record(kind: .failed, heldMs: nil, phone: "", reason: "[ERR_TIMEOUT] no answer", atMs: 2_000)
        let again = DisconnectLog(defaults: defaults).entries()
        XCTAssertEqual(again.map(\.kind), [.dropped, .failed])
        XCTAssertEqual(again.first?.heldMs, 90_000)
        XCTAssertEqual(again.first?.phone, "app in background")
        XCTAssertEqual(again.last?.phone, "")
        XCTAssertNil(again.last?.heldMs)
    }

    func testTheSameFailureRepeatedIsOneRowButADropIsNeverMerged() {
        let log = DisconnectLog(defaults: ephemeralDefaults())
        log.record(kind: .dropped, heldMs: 5_000, phone: "", reason: "lost", atMs: 1_000)
        for i in 0..<4 { log.record(kind: .failed, heldMs: nil, phone: "", reason: "[ERR_TIMEOUT] x", atMs: 2_000 + Int64(i)) }
        log.record(kind: .dropped, heldMs: 5_000, phone: "", reason: "lost", atMs: 9_000)
        let rows = log.entries()
        XCTAssertEqual(rows.map(\.kind), [.dropped, .failed, .dropped])
        XCTAssertEqual(rows[1].count, 4)
        XCTAssertEqual(rows[1].atMs, 2_000)
        XCTAssertEqual(rows[1].lastAtMs, 2_003)
    }

    func testOldestRowsGoPastTheCapacity() {
        let log = DisconnectLog(defaults: ephemeralDefaults(), capacity: 3)
        for i in 0..<5 { log.record(kind: .dropped, heldMs: 1, phone: "", reason: "drop \(i)", atMs: Int64(i)) }
        XCTAssertEqual(log.entries().map(\.reason), ["drop 2", "drop 3", "drop 4"])
    }

    func testReasonsAreOneLineAndCut() {
        XCTAssertEqual(DisconnectLog.clean("a\tb\n  c"), "a b c")
        let long = DisconnectLog.clean(String(repeating: "x", count: 500))
        XCTAssertEqual(long.count, DisconnectLog.maxReason)
        XCTAssertTrue(long.hasSuffix("..."))
        XCTAssertNil(DisconnectLog.decode("not a row"))
    }

    func testAProcessThatEndedWithTheLinkUpIsRecordedAtTheNextLaunch() {
        let defaults = ephemeralDefaults()
        let first = DisconnectLog(defaults: defaults)
        first.linkOpened(atMs: 1_000_000)
        first.linkAlive(atMs: 1_600_000)
        // The process ends here without linkClosed.
        let next = DisconnectLog(defaults: defaults)
        XCTAssertTrue(next.recoverUnclosed(nowMs: 1_600_000 + 45 * 60_000))
        let row = next.entries().last
        XCTAssertEqual(row?.kind, .ended)
        XCTAssertEqual(row?.atMs, 1_600_000, "the row is at the last time the link was seen up")
        XCTAssertEqual(row?.heldMs, 600_000)
        XCTAssertTrue(row?.reason.contains("45 min later") ?? false)
        XCTAssertFalse(next.recoverUnclosed(), "the marker is used once")
    }

    func testALinkClosedInTheProcessLeavesNoMarker() {
        let defaults = ephemeralDefaults()
        let log = DisconnectLog(defaults: defaults)
        log.linkOpened(atMs: 1)
        log.linkClosed()
        log.linkAlive(atMs: 2)
        XCTAssertFalse(DisconnectLog(defaults: defaults).recoverUnclosed())
        XCTAssertTrue(log.entries().isEmpty)
    }

    func testReportLines() {
        XCTAssertEqual(DisconnectLog.lines([], stamp: stamp), ["Disconnects: none recorded"])
        let rows = [
            DisconnectLog.Entry(atMs: 10_000, lastAtMs: 10_000, kind: .dropped, heldMs: 3 * 3600_000 + 5 * 60_000, count: 1,
                                phone: "app in background, Low Power Mode", reason: "Connection lost: x"),
            DisconnectLog.Entry(atMs: 20_000, lastAtMs: 50_000, kind: .failed, heldMs: nil, count: 3, phone: "", reason: "[ERR_TIMEOUT] y"),
            DisconnectLog.Entry(atMs: 60_000, lastAtMs: 60_000, kind: .ended, heldMs: 30_000, count: 1, phone: "", reason: "z"),
        ]
        XCTAssertEqual(DisconnectLog.lines(rows, stamp: stamp), [
            "Disconnects (last 3, kept across restarts, oldest first):",
            "  t10 link lost, held 3 h 5 min [app in background, Low Power Mode]: Connection lost: x",
            "  t20 connect failed, 3 times until t50: [ERR_TIMEOUT] y",
            "  t60 app stopped while connected, held 30 s: z",
        ])
        XCTAssertEqual(DisconnectLog.phoneState(background: true, lowPower: false, bluetoothOn: false), "app in background, Bluetooth off")
        XCTAssertEqual(DisconnectLog.phoneState(background: false, lowPower: false, bluetoothOn: true), "")
    }

    func testTheReportPutsTheLatestRowsAfterLinkAndAllRowsAboveTheLog() {
        let report = SupportReport.build(
            environment: .init(app: "app", phone: "phone"), watchName: "HUAWEI Band 11 Pro-357", device: nil, linkState: "connected",
            log: [], caps: nil, connection: ["Background mode: on", "Disconnects (last 1, ...):"], disconnectLog: ["all rows"]
        )
        let summary = report["summary"] as! String
        let lines = summary.components(separatedBy: "\n")
        let link = lines.firstIndex(of: "Link: connected")!
        XCTAssertEqual(lines[link + 1], "Background mode: on")
        XCTAssertEqual(lines[link + 2], "Disconnects (last 1, ...):")
        XCTAssertTrue((report["log"] as! String).hasPrefix("all rows\n\nLog, oldest first (0 lines):"))
    }
}
