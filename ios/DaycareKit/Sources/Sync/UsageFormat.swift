// Usage meter level and reset wording, like the desktop usage box.

import Foundation

public enum UsageLevel: Sendable {
  case green
  case amber
  case red

  public init(percent: Double) {
    if percent >= 90 {
      self = .red
      return
    }
    self = percent >= 70 ? .amber : .green
  }
}

public enum UsageFormat {
  // "resets in 2h 5m", "resets in 40m", or a weekday and time a day or more out
  public static func reset(_ iso: String?, now: Date = Date(), calendar: Calendar = .current) -> String {
    guard let iso, let date = parse(iso) else {
      return ""
    }
    let seconds = date.timeIntervalSince(now)
    guard seconds > 0 else {
      return "resetting"
    }
    let total = Int((seconds / 60).rounded())
    let hours = total / 60
    let minutes = total % 60
    guard hours < 24 else {
      return "resets " + date.formatted(.dateTime.weekday(.abbreviated).hour().minute())
    }
    return hours == 0 ? "resets in \(minutes)m" : "resets in \(hours)h \(minutes)m"
  }

  private static func parse(_ iso: String) -> Date? {
    let fractional = ISO8601DateFormatter()
    fractional.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
    return fractional.date(from: iso) ?? ISO8601DateFormatter().date(from: iso)
  }
}
