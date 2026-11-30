// Archived workers, like the desktop Archived page.

import DaycareKit
import SwiftUI

struct ArchivedView: View {
  @Environment(SessionStore.self) private var store
  @Environment(Router.self) private var router
  @Environment(AppModel.self) private var model
  @Environment(\.dismiss) private var dismiss

  var body: some View {
    NavigationStack {
      List(store.archived) { worker in
        Button {
          dismiss()
          router.open(worker.id)
        } label: {
          VStack(alignment: .leading, spacing: 2) {
            Text(worker.name)
              .foregroundStyle(.primary)
              .lineLimit(1)
            Text(parentName(worker))
              .font(.caption)
              .foregroundStyle(.secondary)
              .lineLimit(1)
          }
        }
        .swipeActions(edge: .trailing) {
          Button("Unarchive") { model.send(.unarchive(SessionTarget(session: worker.id))) }
            .tint(.indigo)
        }
      }
      .overlay {
        if store.archived.isEmpty {
          ContentUnavailableView {
            Text("Nothing archived")
          }
        }
      }
      .navigationTitle("Archived")
      .navigationBarTitleDisplayMode(.inline)
      .toolbar {
        ToolbarItem(placement: .confirmationAction) {
          Button("Done") { dismiss() }
        }
      }
    }
  }

  private func parentName(_ worker: MobileSession) -> String {
    worker.parentId.flatMap { store.sessions[$0]?.name } ?? "No master"
  }
}

extension SessionStore {
  // Archived workers, newest first
  var archived: [MobileSession] {
    sessions.values.filter(\.archived).sorted { $0.createdAt > $1.createdAt }
  }
}
