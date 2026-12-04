// Sidebar collapsed to a strip of status marks.

import { $ } from "./dom.ts"
import { withShortcut } from "./keymap.ts"
import { transition } from "./motion.ts"
import { onSettingsChanged, saveSettings, settings } from "./store.ts"

export const toggleSidebar = () => saveSettings({ sidebarCollapsed: !settings().sidebarCollapsed })

const setCollapsed = (collapsed: boolean) => document.body.classList.toggle("sidebar-collapsed", collapsed)

const applyCollapsed = () => {
  const collapsed = settings().sidebarCollapsed
  if (document.body.classList.contains("sidebar-collapsed") !== collapsed) {
    transition(() => setCollapsed(collapsed))
  }
  const button = $("#toggle-sidebar")
  const label = collapsed ? "Expand sidebar" : "Collapse sidebar"
  button.title = withShortcut(label, "toggleSidebar")
  button.setAttribute("aria-label", label)
  button.setAttribute("aria-expanded", String(!collapsed))
}

export const initSidebarCollapse = () => {
  setCollapsed(settings().sidebarCollapsed)
  applyCollapsed()
  onSettingsChanged(applyCollapsed)
  $("#toggle-sidebar").onclick = toggleSidebar
}
