// A master or chat row with its live workers beneath.

import DaycareKit
import SwiftUI

struct FamilyRows: View {
  let family: SessionFamily
  // Group color along the leading edge
  var tint: Color?

  var body: some View {
    SessionListRow(session: family.master)
      .listRowBackground(tint.map(GroupBar.init))
    ForEach(family.workers) { worker in
      SessionListRow(session: worker)
        .listRowBackground(tint.map(GroupBar.init))
    }
  }
}
