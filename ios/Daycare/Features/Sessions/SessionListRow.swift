// List row for one session: opens it, swipes to close or archive.

import DaycareKit
import SwiftUI

struct SessionListRow: View {
  let session: MobileSession

  @Environment(SessionStore.self) private var store
  @Environment(AppModel.self) private var model

  var body: some View {
    NavigationLink(value: session.id) {
      row
    }
    .swipeActions(edge: .trailing) {
      swipe
    }
    .modifier(GroupingActions(session: session))
  }

  @ViewBuilder
  private var row: some View {
    if session.role == .worker && session.parentId.flatMap({ store.sessions[$0] }) != nil {
      WorkerRow(session: session, status: store.status(of: session))
    } else {
      SessionRow(session: session, status: store.status(of: session), workers: store.workers(of: session.id).filter { !$0.archived }.count)
    }
  }

  private var target: SessionTarget { SessionTarget(session: session.id) }

  @ViewBuilder
  private var swipe: some View {
    if session.role == .worker {
      if session.archived {
        Button("Unarchive") { model.send(.unarchive(target)) }
      } else {
        Button("Archive") { model.send(.archive(target)) }
          .tint(.indigo)
      }
    }
    if session.closed {
      Button("Reopen") { model.send(.reopen(target)) }
        .tint(.green)
    } else {
      Button("Close") { model.send(.close(target)) }
        .tint(.orange)
    }
  }
}
