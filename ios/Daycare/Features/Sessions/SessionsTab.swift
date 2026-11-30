// Sessions navigation stack: home list, detail, new session sheet.

import DaycareKit
import SwiftUI

struct SessionsTab: View {
  @Environment(Router.self) private var router
  @State private var creating = false
  @State private var showingArchived = false
  @AppStorage("showClosed") private var showClosed = true

  var body: some View {
    @Bindable var router = router
    NavigationStack(path: $router.sessionPath) {
      SessionListView(showClosed: showClosed)
        .navigationTitle("Daycare")
        .navigationDestination(for: SessionId.self) { id in
          SessionDetailView(id: id)
        }
        .toolbar {
          ToolbarItem(placement: .topBarLeading) {
            HomeMenu(showClosed: $showClosed, showingArchived: $showingArchived)
          }
          ToolbarItem(placement: .topBarTrailing) {
            Button {
              creating = true
            } label: {
              Image(systemName: "plus")
            }
            .accessibilityLabel("New session")
          }
        }
    }
    .sheet(isPresented: $creating) {
      NewSessionView()
    }
    .sheet(isPresented: $showingArchived) {
      ArchivedView()
    }
  }
}

// Home list options: closed sessions and archived workers
struct HomeMenu: View {
  @Binding var showClosed: Bool
  @Binding var showingArchived: Bool

  @Environment(SessionStore.self) private var store

  var body: some View {
    Menu {
      Toggle("Show closed", isOn: $showClosed)
      Button(archivedLabel) {
        showingArchived = true
      }
    } label: {
      Image(systemName: "line.3.horizontal")
    }
    .accessibilityLabel("Menu")
  }

  private var archivedLabel: String {
    let count = store.archived.count
    return count == 0 ? "Archived" : "Archived \(count)"
  }
}
