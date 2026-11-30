// Desktop plan usage, same numbers as /usage; mirrors src/shared/usage.ts.

public struct UsageLimit: Codable, Hashable, Sendable {
  // session, weekly_all, weekly_opus, weekly_sonnet, or newer kinds
  public var kind: String
  public var label: String
  // 0 to 100
  public var percent: Double
  // ISO 8601; null when unknown
  public var resetsAt: String?

  public init(kind: String, label: String, percent: Double, resetsAt: String?) {
    self.kind = kind
    self.label = label
    self.percent = percent
    self.resetsAt = resetsAt
  }
}

public struct Usage: Codable, Hashable, Sendable {
  public var limits: [UsageLimit]
  // Epoch ms; 0 before any fetch
  public var fetchedAt: Double

  public init(limits: [UsageLimit], fetchedAt: Double) {
    self.limits = limits
    self.fetchedAt = fetchedAt
  }
}
