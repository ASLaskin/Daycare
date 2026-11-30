// Plan limits at the top of home: one summary row, tap for meters and resets.

import DaycareKit
import SwiftUI

struct UsageSection: View {
  @Environment(SessionStore.self) private var store
  @AppStorage("usageExpanded") private var expanded = false

  var body: some View {
    if let usage = store.usage, !usage.limits.isEmpty {
      Section {
        Button {
          withAnimation(.snappy) { expanded.toggle() }
        } label: {
          summary(usage)
        }
        .buttonStyle(.plain)
        .accessibilityHint(expanded ? "Hides limit details" : "Shows limit details")
        if expanded {
          ForEach(usage.limits, id: \.kind) { limit in
            UsageMeter(limit: limit)
          }
          if usage.fetchedAt > 0 {
            Text("Updated \(Formatting.age(since: usage.fetchedAt / 1000))")
              .font(.caption)
              .foregroundStyle(.secondary)
          }
        }
      }
    }
  }

  // Each limit as label and percent, plus a chevron
  private func summary(_ usage: Usage) -> some View {
    HStack(spacing: 14) {
      ForEach(usage.limits, id: \.kind) { limit in
        HStack(spacing: 4) {
          Text(limit.label)
            .foregroundStyle(.secondary)
          Text("\(Int(limit.percent.rounded()))%")
            .monospacedDigit()
            .foregroundStyle(UsageMeter.color(limit.percent))
        }
        .lineLimit(1)
      }
      Spacer(minLength: 4)
      Image(systemName: "chevron.down")
        .font(.caption.weight(.semibold))
        .foregroundStyle(.secondary)
        .rotationEffect(.degrees(expanded ? 0 : -90))
    }
    .font(.subheadline.weight(.medium))
    .contentShape(Rectangle())
  }
}

struct UsageMeter: View {
  let limit: UsageLimit

  var body: some View {
    VStack(alignment: .leading, spacing: 5) {
      HStack(alignment: .firstTextBaseline) {
        Text(limit.label)
          .font(.subheadline.weight(.medium))
        Text("\(Int(limit.percent.rounded()))%")
          .font(.subheadline.monospacedDigit())
          .foregroundStyle(UsageMeter.color(limit.percent))
        Spacer()
        Text(UsageFormat.reset(limit.resetsAt))
          .font(.caption)
          .foregroundStyle(.secondary)
      }
      ProgressView(value: min(100, max(0, limit.percent)), total: 100)
        .tint(UsageMeter.color(limit.percent))
    }
    .padding(.vertical, 2)
  }

  static func color(_ percent: Double) -> Color {
    switch UsageLevel(percent: percent) {
    case .green: .green
    case .amber: .orange
    case .red: .red
    }
  }
}
