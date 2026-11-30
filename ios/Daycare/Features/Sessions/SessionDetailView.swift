// One session: transcript, its pending approvals, composer.

import DaycareKit
import SwiftUI

struct SessionDetailView: View {
  let id: SessionId

  @Environment(SessionStore.self) private var store
  @Environment(TranscriptStore.self) private var transcripts
  @Environment(MediaStore.self) private var media
  @Environment(Router.self) private var router

  var body: some View {
    Group {
      if let session = store.sessions[id] {
        content(session)
      } else {
        ContentUnavailableView {
          Text("Session removed")
        }
      }
    }
    .navigationBarTitleDisplayMode(.inline)
    .navigationBarBackButtonHidden()
    .toolbar(.hidden, for: .tabBar)
    .toolbar {
      ToolbarItem(placement: .topBarLeading) {
        Button {
          router.home()
        } label: {
          Image(systemName: "house")
        }
        .accessibilityLabel("Home")
      }
    }
    .onAppear {
      transcripts.open(id)
      router.visibleSession = id
      Task {
        await media.refresh(id)
      }
    }
    .onDisappear {
      transcripts.close(id)
      if router.visibleSession == id {
        router.visibleSession = nil
      }
    }
  }

  private func content(_ session: MobileSession) -> some View {
    TranscriptView(session: session)
      .safeAreaInset(edge: .bottom, spacing: 0) {
        VStack(spacing: 0) {
          SessionApprovals(session: id)
          ComposerView(session: session)
        }
      }
      .toolbar {
        ToolbarItem(placement: .principal) {
          SessionTitle(session: session)
        }
        ToolbarItem(placement: .topBarTrailing) {
          SessionMenu(session: session)
        }
      }
  }
}

// Name over kind and status
struct SessionTitle: View {
  let session: MobileSession

  @Environment(SessionStore.self) private var store

  var body: some View {
    VStack(spacing: 0) {
      Text(session.name)
        .font(.headline)
        .lineLimit(1)
      HStack(spacing: 6) {
        RoleTag(session: session)
        StatusText(status: store.status(of: session))
      }
    }
    .frame(maxWidth: 240)
  }
}

// Pending approvals for this session, above the composer
struct SessionApprovals: View {
  let session: SessionId
  @Environment(SessionStore.self) private var store

  var body: some View {
    let approvals = store.approvals(for: session)
    if !approvals.isEmpty {
      ScrollView {
        VStack(spacing: 8) {
          ForEach(approvals) { approval in
            ApprovalCard(approval: approval, showsSession: false)
          }
        }
        .padding(.horizontal)
        .padding(.vertical, 8)
      }
      .frame(maxHeight: 280)
      .fixedSize(horizontal: false, vertical: true)
      .background(.bar)
    }
  }
}
