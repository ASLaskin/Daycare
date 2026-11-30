// Usage levels and reset wording.

import Foundation
import Testing
import DaycareKit

@Suite struct UsageFormatTests {
  private let now = Date(timeIntervalSince1970: 1_800_000_000)

  private func iso(_ offset: Double) -> String {
    ISO8601DateFormatter().string(from: now.addingTimeInterval(offset))
  }

  @Test func levelsMatchDesktop() {
    #expect(UsageLevel(percent: 42) == .green)
    #expect(UsageLevel(percent: 70) == .amber)
    #expect(UsageLevel(percent: 95) == .red)
  }

  @Test func resetWording() {
    #expect(UsageFormat.reset(iso(40 * 60), now: now) == "resets in 40m")
    #expect(UsageFormat.reset(iso(2 * 3600 + 5 * 60), now: now) == "resets in 2h 5m")
    #expect(UsageFormat.reset(iso(2 * 3600 - 10), now: now) == "resets in 2h 0m")
    #expect(UsageFormat.reset(iso(-60), now: now) == "resetting")
    #expect(UsageFormat.reset(nil, now: now) == "")
    #expect(UsageFormat.reset(iso(3 * 86400), now: now).hasPrefix("resets "))
  }
}
