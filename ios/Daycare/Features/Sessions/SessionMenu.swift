// Session hamburger menu: media, related sessions, model, and session actions.

import DaycareKit
import SwiftUI

struct SessionMenu: View {
  let session: MobileSession

  @Environment(AppModel.self) private var model
  @Environment(SessionStore.self) private var store
  @Environment(MediaStore.self) private var media
  @Environment(Router.self) private var router
  @State private var renaming = false
  @State private var newName = ""
  @State private var confirmingRemove = false
  @State private var showingMedia = false
  @State private var grouping = false

  private var target: SessionTarget { SessionTarget(session: session.id) }

  var body: some View {
    Menu {
      Section {
        Button(mediaLabel) { showingMedia = true }
        related
      }
      if let catalog = store.catalog, session.provider == .claude {
        Section {
          Picker("Model", selection: modelBinding) {
            ForEach(catalog.models) { Text($0.label).tag($0.id) }
          }
          .pickerStyle(.menu)
          Picker("Effort", selection: effortBinding) {
            ForEach(catalog.efforts) { Text($0.label).tag($0.id) }
          }
          .pickerStyle(.menu)
        }
      }
      Section {
        if session.state == .running {
          Button("Interrupt") { model.send(.interrupt(target)) }
        }
        Button("Rename") {
          newName = session.name
          renaming = true
        }
        if session.role == .master {
          Button("Group with") { grouping = true }
        }
      }
      Section {
        lifecycle
        Button("Remove", role: .destructive) { confirmingRemove = true }
      }
    } label: {
      Image(systemName: "line.3.horizontal")
    }
    .accessibilityLabel("Session menu")
    .sheet(isPresented: $showingMedia) {
      MediaGalleryView(session: session.id)
    }
    .sheet(isPresented: $grouping) {
      GroupWithSheet(session: session)
    }
    .alert("Rename", isPresented: $renaming) {
      TextField("Name", text: $newName)
      Button("Save", action: rename)
      Button("Cancel", role: .cancel) {}
    }
    .confirmationDialog("Remove \(session.name)?", isPresented: $confirmingRemove, titleVisibility: .visible) {
      Button("Remove and delete history", role: .destructive) {
        router.home()
        model.send(.remove(target))
      }
    } message: {
      Text(session.role == .master ? "Its workers and all history are deleted too." : "Its history is deleted too.")
    }
  }

  private var mediaLabel: String {
    let count = media.list(session.id).count
    return count == 0 ? "Media" : "Media \(count)"
  }

  // Master for a worker; workers for a master
  @ViewBuilder
  private var related: some View {
    if let parent = session.parentId.flatMap({ store.sessions[$0] }) {
      Button("Open \(parent.name)") { router.open(parent.id) }
    }
    let workers = store.workers(of: session.id).filter { !$0.archived }
    if !workers.isEmpty {
      Menu("Workers \(workers.count)") {
        ForEach(workers) { worker in
          Button("\(worker.name), \(store.status(of: worker).label)") { router.open(worker.id) }
        }
      }
    }
  }

  @ViewBuilder
  private var lifecycle: some View {
    if session.closed {
      Button("Reopen") { model.send(.reopen(target)) }
    } else {
      Button("Stop and close") { model.send(.close(target)) }
    }
    if session.role == .worker {
      if session.archived {
        Button("Unarchive") { model.send(.unarchive(target)) }
      } else {
        Button("Archive") { model.send(.archive(target)) }
      }
    }
  }

  private func rename() {
    let name = newName.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !name.isEmpty else {
      return
    }
    model.send(.rename(Rename(session: session.id, name: name)))
  }

  private var modelBinding: Binding<String> {
    Binding(
      get: { session.model ?? store.catalog?.model ?? "" },
      set: { model.send(.model(SetModel(session: session.id, model: $0))) }
    )
  }

  private var effortBinding: Binding<String> {
    Binding(
      get: { session.effort ?? store.catalog?.effort ?? "" },
      set: { model.send(.effort(SetEffort(session: session.id, effort: $0))) }
    )
  }
}
