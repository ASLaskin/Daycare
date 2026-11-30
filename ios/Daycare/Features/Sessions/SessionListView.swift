// Open masters and chats with their workers, groups inline, closed ones below.

import DaycareKit
import SwiftUI

struct SessionListView: View {
  let showClosed: Bool

  @Environment(SessionStore.self) private var store

  var body: some View {
    List {
      ConnectionBanner()
      UsageSection()
      ForEach(entries) { entry in
        switch entry {
        case .single(let family):
          Section {
            FamilyRows(family: family)
          }
        case .group(let group, let members):
          GroupSection(group: group, members: members)
        }
      }
      let orphans = store.orphans.filter { !$0.archived }
      if !orphans.isEmpty {
        Section("Workers") {
          ForEach(orphans) { SessionListRow(session: $0) }
        }
      }
      if showClosed && !closed.isEmpty {
        Section("Closed") {
          ForEach(closed) { SessionListRow(session: $0.master) }
        }
      }
    }
    .listStyle(.insetGrouped)
    .listSectionSpacing(12)
    .overlay {
      placeholder
    }
  }

  @ViewBuilder
  private var placeholder: some View {
    if !store.loaded && store.sessions.isEmpty {
      ProgressView("Waiting for the Mac")
    }
    if store.loaded && store.sessions.isEmpty {
      ContentUnavailableView {
        Text("No sessions")
      } description: {
        Text("Start one with the plus button.")
      }
    }
  }

  private var entries: [SessionListEntry] {
    GroupLayout.entries(store.families.filter { !$0.master.closed }, groups: store.groups)
  }

  private var closed: [SessionFamily] {
    store.families.filter(\.master.closed)
  }
}
