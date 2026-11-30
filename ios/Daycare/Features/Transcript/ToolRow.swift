// Tool call: one quiet line, tap for input and output.

import DaycareKit
import SwiftUI

struct ToolRow: View {
  let call: ToolCall
  static let outputLimit = 4000

  @State private var expanded = false

  var body: some View {
    VStack(alignment: .leading, spacing: 6) {
      Button {
        withAnimation(.snappy) { expanded.toggle() }
      } label: {
        ToolLine(call: call)
      }
      .buttonStyle(.plain)
      if expanded {
        details
      }
    }
  }

  private var details: some View {
    VStack(alignment: .leading, spacing: 8) {
      if let input = call.start?.input, input != .null {
        code(input.pretty())
      }
      if let end = call.end, !end.content.isEmpty {
        code(String(end.content.prefix(ToolRow.outputLimit)))
          .foregroundStyle(end.isError ? .red : .primary)
      }
    }
  }

  private func code(_ text: String) -> some View {
    ScrollView(.horizontal) {
      Text(text)
        .font(.caption.monospaced())
        .textSelection(.enabled)
    }
    .padding(8)
    .background(.background.opacity(0.6), in: RoundedRectangle(cornerRadius: 8))
  }
}

// Name and title, with a state only while running or after a failure
struct ToolLine: View {
  let call: ToolCall

  var body: some View {
    HStack(alignment: .firstTextBaseline, spacing: 6) {
      Text(call.start?.name ?? "Tool")
        .font(.footnote.weight(.semibold))
      Text(call.start?.title ?? "")
        .font(.footnote)
        .foregroundStyle(.secondary)
        .lineLimit(1)
      Spacer(minLength: 4)
      if let state {
        Text(state.label)
          .font(.caption)
          .foregroundStyle(state.color)
      }
    }
    .contentShape(Rectangle())
  }

  private var state: (label: String, color: Color)? {
    guard let end = call.end else {
      return ("Running", .blue)
    }
    return end.isError ? ("Failed", .red) : nil
  }
}

// Permission prompt in the transcript; live ones are answered from the card
struct PermissionRow: View {
  let permission: PermissionEvent
  let resolved: PermissionResolvedEvent?

  var body: some View {
    HStack(alignment: .firstTextBaseline) {
      Text(permission.title.isEmpty ? permission.name : permission.title)
        .font(.footnote.weight(.semibold))
        .lineLimit(2)
      Spacer()
      Text(state)
        .font(.caption)
        .foregroundStyle(.secondary)
    }
    .padding(10)
    .background(.orange.opacity(0.12), in: RoundedRectangle(cornerRadius: 10))
  }

  private var state: String {
    guard let resolved else {
      return "Waiting for you"
    }
    if resolved.reason == .cancelled {
      return "Withdrawn"
    }
    return resolved.allowed ? "Allowed" : "Denied"
  }
}
