// Tool runs: back to back calls fold, anything else splits them.

import Testing
import DaycareKit

@Suite struct TranscriptBlocksTests {
  private func tool(_ id: ToolUseId, entry: Entry) -> HistoryRow {
    HistoryRow(entry: entry, event: .toolStart(ToolStartEvent(toolUseId: id, name: "Bash", title: id.rawValue, input: .null, parentToolUseId: nil)))
  }

  private func text(_ text: String, entry: Entry) -> HistoryRow {
    HistoryRow(entry: entry, event: .text(TextEvent(block: "b\(entry)", text: text)))
  }

  @Test func backToBackToolsFoldIntoOneRun() {
    let items = TranscriptItems.build([text("a", entry: 1), tool("t1", entry: 2), tool("t2", entry: 3), text("b", entry: 4), tool("t3", entry: 5)])
    let blocks = TranscriptBlocks.build(items)
    #expect(blocks.count == 4)
    guard case .tools(let run) = blocks[1] else {
      Issue.record("Expected a tool run")
      return
    }
    #expect(run.count == 2)
    #expect(blocks[1].entries == [2, 3])
    guard case .tools(let single) = blocks[3] else {
      Issue.record("Expected a run of one")
      return
    }
    #expect(single.count == 1)
  }

  @Test func runKeepsItsIdAsItGrows() {
    let one = TranscriptBlocks.build(TranscriptItems.build([tool("t1", entry: 1)]))
    let two = TranscriptBlocks.build(TranscriptItems.build([tool("t1", entry: 1), tool("t2", entry: 2)]))
    #expect(one[0].id == two[0].id)
  }
}
