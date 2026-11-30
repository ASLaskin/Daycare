// Plus button that expands to photo library and camera.

import PhotosUI
import SwiftUI

struct AttachMenu: View {
  @Bindable var attachments: PhotoAttachments

  @State private var picking = false
  @State private var showingCamera = false

  var body: some View {
    Menu {
      Button("Photo library") { picking = true }
      if CameraPicker.isAvailable {
        Button("Camera") { showingCamera = true }
      }
    } label: {
      Image(systemName: attachments.importing ? "ellipsis" : "plus")
        .font(.body.weight(.semibold))
        .frame(width: 34, height: 34)
        .background(.quaternary.opacity(0.6), in: Circle())
    }
    .accessibilityLabel("Attach")
    .photosPicker(isPresented: $picking, selection: $attachments.selection, maxSelectionCount: PhotoAttachments.limit, matching: .images)
    .fullScreenCover(isPresented: $showingCamera) {
      CameraPicker { attachments.add($0) }
        .ignoresSafeArea()
    }
  }
}
