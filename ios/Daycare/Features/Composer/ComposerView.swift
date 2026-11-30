// Attach button, message field and one send or stop button; queues through the outbox.

import DaycareKit
import SwiftUI

struct ComposerView: View {
  let session: MobileSession

  @Environment(AppModel.self) private var model
  @State private var text = ""
  @State private var attachments = PhotoAttachments()
  @FocusState private var focused: Bool

  private var canSend: Bool {
    !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || !attachments.photos.isEmpty
  }

  var body: some View {
    VStack(spacing: 6) {
      PhotoTray(attachments: attachments)
      if let error = attachments.error {
        Text(error)
          .font(.caption)
          .foregroundStyle(.red)
      }
      HStack(alignment: .bottom, spacing: 8) {
        AttachMenu(attachments: attachments)
        TextField(session.closed ? "Message to reopen" : "Message", text: $text, axis: .vertical)
          .lineLimit(1...6)
          .focused($focused)
          .padding(.horizontal, 14)
          .padding(.vertical, 8)
          .frame(minHeight: 34)
          .background(.quaternary.opacity(0.6), in: RoundedRectangle(cornerRadius: 18))
        action
      }
    }
    .padding(.horizontal, 12)
    .padding(.vertical, 8)
    .background(.bar)
  }

  // Stop while running with nothing typed, otherwise send
  @ViewBuilder
  private var action: some View {
    if session.state == .running && !canSend {
      Button {
        model.send(.interrupt(SessionTarget(session: session.id)))
      } label: {
        Image(systemName: "stop.fill")
          .font(.footnote)
          .frame(width: 34, height: 34)
          .foregroundStyle(.white)
          .background(.red, in: Circle())
      }
      .accessibilityLabel("Stop")
    } else {
      Button(action: send) {
        Image(systemName: "arrow.up")
          .font(.body.weight(.semibold))
          .frame(width: 34, height: 34)
          .foregroundStyle(.white)
          .background(canSend ? AnyShapeStyle(.tint) : AnyShapeStyle(.quaternary), in: Circle())
      }
      .disabled(!canSend)
      .accessibilityLabel("Send")
    }
  }

  private func send() {
    let message = text.trimmingCharacters(in: .whitespacesAndNewlines)
    model.send(.send(SendMessage(session: session.id, text: message, files: [])), photos: attachments.outgoing)
    text = ""
    attachments.clear()
  }
}
