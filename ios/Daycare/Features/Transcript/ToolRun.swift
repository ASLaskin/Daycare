// Back to back tool calls in one box: latest call shown, tap for the rest.

import DaycareKit
import SwiftUI

struct ToolRun: View {
  let items: [TranscriptItem]

  @State private var expanded = false

  private var calls: [ToolCall] {
    items.compactMap { item in
      guard case .tool(let call) = item.content else {
        return nil
      }
      return call
    }
  }

  var body: some View {
    VStack(alignment: .leading, spacing: 8) {
      if calls.count > 1 {
        header
      }
      if expanded || calls.count == 1 {
        ForEach(items) { item in
          if case .tool(let call) = item.content {
            ToolRow(call: call)
          }
        }
      }
      if !expanded && calls.count > 1, let last = calls.last {
        ToolLine(call: last)
      }
    }
    .padding(.horizontal, 12)
    .padding(.vertical, 9)
    .background(.quaternary.opacity(0.3), in: RoundedRectangle(cornerRadius: 12))
  }

  private var header: some View {
    Button {
      withAnimation(.snappy) { expanded.toggle() }
    } label: {
      HStack {
        Text(summary)
          .font(.caption.weight(.medium))
          .foregroundStyle(.secondary)
        Spacer()
        Text(expanded ? "Less" : "All")
          .font(.caption)
          .foregroundStyle(.tint)
      }
      .contentShape(Rectangle())
    }
    .buttonStyle(.plain)
  }

  private var summary: String {
    let failed = calls.filter { $0.end?.isError == true }.count
    let base = Formatting.count(calls.count, "tool call")
    return failed == 0 ? base : "\(base), \(failed) failed"
  }
}
