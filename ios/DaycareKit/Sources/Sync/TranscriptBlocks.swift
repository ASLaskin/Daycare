// Transcript items with back to back tool calls folded into one run.

public enum TranscriptBlock: Hashable, Sendable, Identifiable {
  case item(TranscriptItem)
  case tools([TranscriptItem])

  // A run keeps its first call's id as it grows
  public var id: String {
    switch self {
    case .item(let item): item.id
    case .tools(let items): items.first?.id ?? ""
    }
  }

  public var entries: [Entry] {
    switch self {
    case .item(let item): item.entries
    case .tools(let items): items.flatMap(\.entries)
    }
  }
}

public enum TranscriptBlocks {
  public static func build(_ items: [TranscriptItem]) -> [TranscriptBlock] {
    items.reduce(into: [TranscriptBlock]()) { blocks, item in
      guard case .tool = item.content else {
        blocks.append(.item(item))
        return
      }
      guard case .tools(let run) = blocks.last else {
        blocks.append(.tools([item]))
        return
      }
      blocks[blocks.count - 1] = .tools(run + [item])
    }
  }
}
