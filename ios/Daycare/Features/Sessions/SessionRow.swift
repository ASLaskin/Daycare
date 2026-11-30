// Master or chat row: name, kind and status, latest line, folder and age.

import DaycareKit
import SwiftUI

struct SessionRow: View {
  let session: MobileSession
  let status: SessionStatus
  let workers: Int

  var body: some View {
    VStack(alignment: .leading, spacing: 3) {
      HStack(alignment: .firstTextBaseline, spacing: 6) {
        Text(session.name)
          .font(.body.weight(.semibold))
          .lineLimit(1)
        RoleTag(session: session)
        Spacer(minLength: 8)
        StatusText(status: status)
      }
      if let preview = session.preview, !preview.isEmpty {
        Text(preview)
          .font(.subheadline)
          .foregroundStyle(.secondary)
          .lineLimit(1)
      }
      HStack {
        Text(meta)
        Spacer()
        if let at = session.lastEventAt {
          Text(Formatting.age(since: at / 1000))
        }
      }
      .font(.caption)
      .foregroundStyle(.tertiary)
      .lineLimit(1)
    }
    .padding(.vertical, 2)
  }

  // Folder, plus the worker count for masters
  private var meta: String {
    let folder = session.cwd.rawValue.split(separator: "/").last.map(String.init) ?? session.cwd.rawValue
    guard workers > 0 else {
      return folder
    }
    return "\(folder), \(Formatting.count(workers, "worker"))"
  }
}

// Worker beneath its master: one line, name and status
struct WorkerRow: View {
  let session: MobileSession
  let status: SessionStatus

  var body: some View {
    HStack(alignment: .firstTextBaseline, spacing: 6) {
      Text(session.name)
        .font(.subheadline)
        .lineLimit(1)
      Spacer(minLength: 8)
      StatusText(status: status)
    }
    .padding(.leading, 14)
  }
}

struct StatusText: View {
  let status: SessionStatus

  var body: some View {
    Text(status.label)
      .font(.caption.weight(.semibold))
      .foregroundStyle(color)
  }

  private var color: Color {
    switch status {
    case .needsYou: .orange
    case .working, .starting: .blue
    case .done: .green
    case .interrupted, .incomplete: .yellow
    case .idle, .closed, .archived: .secondary
    }
  }
}
