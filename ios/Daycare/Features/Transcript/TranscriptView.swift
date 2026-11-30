// Scrolling transcript: opens at the bottom, follows it, loads older pages when scrolled up.

import DaycareKit
import SwiftUI

struct TranscriptView: View {
  let session: MobileSession

  @Environment(TranscriptStore.self) private var transcripts
  @Environment(MediaStore.self) private var media
  @Environment(Outbox.self) private var outbox
  @State private var position = ScrollPosition(edge: .bottom)
  @State private var atBottom = true
  @State private var viewing: MediaSelection?
  // Hidden until first placed at the bottom, so it never jumps on open
  @State private var revealed = false
  // Older pages wait for a real scroll, not the first layout
  @State private var userScrolled = false

  var body: some View {
    let items = transcripts.items(session.id)
    let blocks = TranscriptBlocks.build(items)
    let mediaByEntry = media.byEntry(session.id)
    ScrollView {
      LazyVStack(alignment: .leading, spacing: 14) {
        header(first: blocks.first?.id)
        ForEach(blocks) { block in
          VStack(alignment: .leading, spacing: 8) {
            blockView(block)
            let attached = block.entries.flatMap { mediaByEntry[$0] ?? [] }
            if !attached.isEmpty {
              MediaStrip(session: session.id, items: attached) { picked in
                viewing = MediaSelection(items: media.list(session.id), start: picked)
              }
            }
          }
          .id(block.id)
        }
        ForEach(outbox.pendingSends(for: session.id)) { item in
          PendingBubble(item: item)
        }
      }
      .scrollTargetLayout()
      .padding()
    }
    .scrollPosition($position)
    .defaultScrollAnchor(.bottom)
    .scrollDismissesKeyboard(.interactively)
    .opacity(revealed ? 1 : 0)
    .overlay {
      if !revealed {
        ProgressView()
      }
    }
    .onScrollGeometryChange(for: Bool.self) { geometry in
      geometry.contentOffset.y + geometry.containerSize.height >= geometry.contentSize.height - 120
    } action: { _, isAtBottom in
      atBottom = isAtBottom
    }
    .onScrollPhaseChange { _, phase in
      if phase == .interacting {
        userScrolled = true
      }
    }
    .task(id: settleKey(items)) {
      await settle(empty: items.isEmpty)
    }
    .onChange(of: tailKey(items)) {
      guard atBottom, revealed else {
        return
      }
      withAnimation(.easeOut(duration: 0.15)) {
        position.scrollTo(edge: .bottom)
      }
    }
    .fullScreenCover(item: $viewing) { selection in
      MediaViewer(session: session.id, items: selection.items, start: selection.start)
    }
  }

  @ViewBuilder
  private func header(first: String?) -> some View {
    let transcript = transcripts.transcripts[session.id]
    if let failure = transcripts.failures[session.id] {
      Button(failure + ", tap to retry") {
        Task {
          await transcripts.sync(session.id)
        }
      }
      .font(.footnote)
    }
    if transcripts.syncing.contains(session.id) && (transcript?.rows.isEmpty ?? true) {
      ProgressView()
        .frame(maxWidth: .infinity)
    }
    if transcript?.hasOlder == true && userScrolled {
      ProgressView()
        .frame(maxWidth: .infinity)
        .onAppear {
          loadOlder(keeping: first)
        }
    }
    if transcript?.hasOlder == false && transcript?.evicted == true {
      Text("Earlier history was discarded")
        .font(.footnote)
        .foregroundStyle(.secondary)
        .frame(maxWidth: .infinity)
    }
  }

  @ViewBuilder
  private func blockView(_ block: TranscriptBlock) -> some View {
    switch block {
    case .item(let item):
      TranscriptRowView(item: item, session: session.id)
    case .tools(let items):
      ToolRun(items: items)
    }
  }

  // Reveals once rows stop arriving, or once an empty sync is over
  private func settle(empty: Bool) async {
    guard !revealed else {
      return
    }
    try? await Task.sleep(for: .milliseconds(empty ? 250 : 60))
    guard !Task.isCancelled, !(empty && transcripts.syncing.contains(session.id)) else {
      return
    }
    position.scrollTo(edge: .bottom)
    try? await Task.sleep(for: .milliseconds(30))
    revealed = true
  }

  private func settleKey(_ items: [TranscriptItem]) -> String {
    "\(items.count)-\(transcripts.syncing.contains(session.id))"
  }

  private func loadOlder(keeping first: String?) {
    Task {
      await transcripts.loadOlder(session.id)
      guard let first else {
        return
      }
      position.scrollTo(id: first, anchor: .top)
    }
  }

  // Changes when a row is added or the streaming tail grows
  private func tailKey(_ items: [TranscriptItem]) -> String {
    let pending = outbox.pendingSends(for: session.id).count
    guard let last = items.last else {
      return "empty-\(pending)"
    }
    guard case .assistant(let text, _) = last.content else {
      return "\(items.count)-\(last.id)-\(pending)"
    }
    return "\(items.count)-\(last.id)-\(text.count)-\(pending)"
  }
}

struct MediaSelection: Identifiable {
  let items: [MediaItem]
  let start: FilePath

  var id: FilePath { start }
}
