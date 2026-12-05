// Settings tabs in display order.

export const PANELS = [
  { id: "general", label: "General" },
  { id: "appearance", label: "Appearance" },
  { id: "layout", label: "Layout" },
  { id: "shortcuts", label: "Shortcuts" },
  { id: "accounts", label: "Accounts" },
  { id: "phone", label: "Phone" },
  { id: "skills", label: "Skills" },
] as const

export type PanelInfo = (typeof PANELS)[number]
export type Panel = PanelInfo["id"]

export const panelRoot = (id: Panel) => document.getElementById(`panel-${id}`)
