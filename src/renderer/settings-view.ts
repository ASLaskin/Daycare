// Settings screen: tab sidebar, search and panels.

import { $, el } from "./dom.ts"
import { transition } from "./motion.ts"
import { initPowerView } from "./power-view.ts"
import { refreshAccounts, renderAccounts, wireAccounts } from "./settings-accounts.ts"
import { refreshFeedAccounts, renderFeedAccounts, wireFeedAccounts } from "./settings-feed-accounts.ts"
import { renderAppearance, wireAppearance } from "./settings-appearance.ts"
import { renderButtons, wireButtons } from "./settings-buttons.ts"
import { renderGeneral, wireGeneral } from "./settings-general.ts"
import { renderLayoutPanel, wireLayoutPanel } from "./settings-layout.ts"
import { type Panel, PANELS } from "./settings-panels.ts"
import { hidePhone, showPhone } from "./settings-phone.ts"
import { initSettingsSearch } from "./settings-search.ts"
import { cancelRecording, renderShortcuts, wireShortcuts } from "./settings-shortcuts.ts"
import * as skills from "./skills/index.ts"
import { initUpdateView } from "./update-view.ts"

const HIT_MS = 1600

let activePanel: Panel = "general"
let searchBox: ReturnType<typeof initSettingsSearch> | null = null

const view = () => $("#settings")

export const isSettingsOpen = () => !view().classList.contains("hidden")

const setOpen = (open: boolean) => {
  view().classList.toggle("hidden", !open)
  document.body.classList.toggle("settings-open", open)
}

export const closeSettings = () => {
  cancelRecording()
  hidePhone()
  setOpen(false)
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
      b.type = "button"
      b.onclick = () => showPanel(p.id)
      return b
    }),
  )
}

const showPanel = (id: Panel) => {
  const changed = id !== activePanel
  cancelRecording()
  activePanel = id
  PANELS.forEach((p) => $(`#panel-${p.id}`).classList.toggle("hidden", p.id !== id))
  $("#settings-heading").textContent = PANELS.find((p) => p.id === id)?.label ?? ""
  renderTabs()
  if (changed) {
    $("#settings-scroll").scrollTop = 0
  }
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

// Opens the option's tab, scrolls to it and flashes it
const jumpTo = (id: Panel, target: HTMLElement) => {
  showPanel(id)
  const smooth = document.documentElement.dataset["motion"] !== "off"
  target.scrollIntoView({ block: "center", behavior: smooth ? "smooth" : "auto" })
  target.classList.remove("settings-hit")
  void target.offsetWidth
  target.classList.add("settings-hit")
  setTimeout(() => target.classList.remove("settings-hit"), HIT_MS)
}

const openSettings = () => {
  renderSettings()
  showPanel(activePanel)
  setOpen(true)
  searchBox?.focus()
}

export const toggleSettings = () => transition(isSettingsOpen() ? closeSettings : openSettings)

// Esc clears the search first, then closes
export const backOutOfSettings = () => {
  if (searchBox?.clear()) {
    return
  }
  toggleSettings()
}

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
  searchBox = initSettingsSearch(jumpTo)
  initUpdateView()
  initPowerView()
  renderTabs()
}
