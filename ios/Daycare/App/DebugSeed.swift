// Sample sessions and groups for screenshots, launched with -DaycareSeed.

#if DEBUG
import DaycareKit
import Foundation

enum DebugSeed {
  static var requested: Bool { ProcessInfo.processInfo.arguments.contains("-DaycareSeed") }

  // Session to open at launch, from -DaycareOpen <id>
  static var openSession: SessionId? {
    let args = ProcessInfo.processInfo.arguments
    guard let index = args.firstIndex(of: "-DaycareOpen"), args.indices.contains(index + 1) else {
      return nil
    }
    return SessionId(args[index + 1])
  }

  // Checkout refactor conversation with a run of tool calls
  static var transcript: Transcript {
    let tools = [("t1", "Read", "src/cart/reducer.ts"), ("t2", "Grep", "useCart"), ("t3", "Bash", "bun test cart")]
    let calls = tools.enumerated().flatMap { index, tool in
      [
        HistoryRow(entry: 3 + index * 2, event: .toolStart(ToolStartEvent(toolUseId: ToolUseId(tool.0), name: tool.1, title: tool.2, input: .null, parentToolUseId: nil))),
        HistoryRow(entry: 4 + index * 2, event: .toolEnd(ToolEndEvent(toolUseId: ToolUseId(tool.0), isError: false, content: "ok", structured: nil))),
      ]
    }
    let rows =
      [
        HistoryRow(entry: 1, event: .user(UserEvent(text: "Split the cart reducer, it is way too big", images: [], omittedImages: 0, files: []))),
        HistoryRow(entry: 2, event: .text(TextEvent(block: "a", text: "Looking at the reducer and its callers first."))),
      ] + calls + [
        HistoryRow(entry: 9, event: .text(TextEvent(block: "b", text: "Splitting into `items.ts` and `totals.ts`. Tests pass on the old shape, moving on."))),
      ]
    return Transcript(rows: rows, hasOlder: false, evicted: false)
  }

  static let pairing = PairingLink(host: "preview.local", port: 7443, token: "preview")

  static var snapshot: Snapshot {
    let now = Date().timeIntervalSince1970 * 1000
    let minutes = { (n: Double) in now - n * 60_000 }
    let sessions = [
      session("s1", "Checkout refactor", master: true, at: minutes(5), state: .running, preview: "Splitting the cart reducer into two files"),
      session("s2", "Release notes", master: false, at: minutes(20), preview: "Drafted the changelog for 1.4"),
      session("s3", "Flaky e2e", master: true, at: minutes(30), preview: "The retry wraps the wrong promise"),
      session("w1", "Fix cart tests", master: false, at: minutes(4), state: .running, parent: "s1"),
      session("s4", "Docs site", master: true, at: minutes(60), preview: "Deployed preview"),
      session("s5", "Ask about SQL", master: false, at: minutes(90), preview: "Use a window function"),
      session("s6", "Icon ideas", master: false, at: minutes(120), preview: "Three directions"),
    ]
    let groups = [
      SessionGroup(id: "g1", name: "Payments", color: .teal, collapsed: false, members: ["s1", "s2", "s3"]),
      SessionGroup(id: "g2", name: "Side quests", color: .violet, collapsed: true, members: ["s4", "s5", "s6"]),
    ]
    let power = PowerState(mode: .whileRunning, holding: true, busyCount: 1, battery: nil, lidClosed: nil, error: nil)
    let hour = 3_600_000.0
    let resets = { (ms: Double) in ISO8601DateFormatter().string(from: Date(timeIntervalSince1970: (now + ms) / 1000)) }
    let usage = Usage(
      limits: [
        UsageLimit(kind: "session", label: "Session", percent: 42, resetsAt: resets(2 * hour)),
        UsageLimit(kind: "weekly_all", label: "Week", percent: 71, resetsAt: resets(80 * hour)),
      ],
      fetchedAt: minutes(1)
    )
    return Snapshot(
      epoch: "seed", seq: 0, sessions: sessions, approvals: [], power: power, catalog: nil, usage: usage, unavailable: [],
      groups: groups
    )
  }

  private static func session(
    _ id: SessionId, _ name: String, master: Bool, at: Double, state: SessionState = .idle, parent: SessionId? = nil,
    preview: String? = nil
  ) -> MobileSession {
    MobileSession(
      id: id, provider: .claude, nativeId: nil, role: parent == nil ? .master : .worker, masterMode: master, parentId: parent,
      name: name, icon: nil, cwd: "/Users/me/code/shop", model: "opus", effort: "high", permissionMode: .default, state: state,
      closed: false, archived: false, error: nil, createdAt: at, run: 1, accountId: "default", configDir: nil,
      live: state == .running, lastEntry: nil, lastEventAt: at, preview: preview
    )
  }
}
#endif
