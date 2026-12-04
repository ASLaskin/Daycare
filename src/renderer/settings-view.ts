// Settings screen: tabs and panels.

import { $, el } from "./dom.ts"
import { transition } from "./motion.ts"
import { initPowerView } from "./power-view.ts"
import { refreshAccounts, renderAccounts, wireAccounts } from "./settings-accounts.ts"
import { refreshFeedAccounts, renderFeedAccounts, wireFeedAccounts } from "./settings-feed-accounts.ts"
import { renderAppearance, wireAppearance } from "./settings-appearance.ts"
import { renderButtons, wireButtons } from "./settings-buttons.ts"
import { renderGeneral, wireGeneral } from "./settings-general.ts"
import { renderLayoutPanel, wireLayoutPanel } from "./settings-layout.ts"
import { hidePhone, showPhone } from "./settings-phone.ts"
import { cancelRecording, renderShortcuts, wireShortcuts } from "./settings-shortcuts.ts"
import * as skills from "./skills/index.ts"
import { initUpdateView } from "./update-view.ts"

const PANELS = [
  { id: "general", label: "General" },
  { id: "appearance", label: "Appearance" },
  { id: "layout", label: "Layout" },
  { id: "shortcuts", label: "Shortcuts" },
  { id: "accounts", label: "Accounts" },
  { id: "phone", label: "Phone" },
  { id: "skills", label: "Skills" },
] as const
type Panel = (typeof PANELS)[number]["id"]
let activePanel: Panel = "general"

const view = () => $("#settings")

export const isSettingsOpen = () => !view().classList.contains("hidden")

export const closeSettings = () => {
  cancelRecording()
  hidePhone()
  view().classList.add("hidden")
}

export const renderSettings = () => {
  renderGeneral()
  renderButtons()
  renderAppearance()
  renderLayoutPanel()
  renderShortcuts()
  renderAccounts()
  renderFeedAccounts()
}

export const renderTabs = () => {
  $("#settings-tabs").replaceChildren(
    ...PANELS.map((p) => {
      const b = el("button", p.id === activePanel ? "active" : null, p.label)
      b.onclick = () => showPanel(p.id)
      return b
    }),
  )
}

const showPanel = (id: Panel) => {
  cancelRecording()
  activePanel = id
  PANELS.forEach((p) => $(`#panel-${p.id}`).classList.toggle("hidden", p.id !== id))
  renderTabs()
  if (id === "skills") {
    skills.refresh()
  }
  if (id === "accounts") {
    void refreshAccounts()
    void refreshFeedAccounts()
  }
  if (id === "phone") {
    showPhone()
    return
  }
  hidePhone()
}

const openSettings = () => {
  renderSettings()
  renderTabs()
  view().classList.remove("hidden")
  if (activePanel === "phone") {
    showPhone()
  }
}

export const toggleSettings = () => transition(isSettingsOpen() ? closeSettings : openSettings)

export const initSettingsView = () => {
  wireGeneral()
  wireButtons()
  wireAppearance()
  wireLayoutPanel()
  wireShortcuts()
  wireAccounts()
  wireFeedAccounts()
  $("#open-settings").onclick = toggleSettings
  $("#close-settings").onclick = closeSettings
  initUpdateView()
  initPowerView()
  renderTabs()
}
