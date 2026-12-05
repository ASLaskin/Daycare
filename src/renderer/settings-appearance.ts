// Settings appearance panel.

import type { Settings } from "../shared/settings.ts"
import { FONTS, MONOS, MOTIONS } from "./appearance.ts"
import { $, el } from "./dom.ts"
import { choicePicker, input, onSelect, onToggle, segPicker, select } from "./fields.ts"
import { showContext } from "./context-meter.ts"
import { refreshContexts } from "./pane.ts"
import { renderSidebar } from "./sidebar.ts"
import { saveSettings, settings } from "./store.ts"
import { mountThemeEditor, renderThemeEditor } from "./theme/editor.ts"
import { renderWindow, wireWindow } from "./settings-window.ts"
import { renderThemePicker } from "./theme/picker.ts"

const renderPickers = () => {
  const root = document.documentElement.dataset
  segPicker($("#motion-picker"), MOTIONS, root["motion"] ?? "", (motion) => saveSettings({ motion }))
  choicePicker($("#font-picker"), FONTS, root["font"] ?? "", (font) => saveSettings({ font }), (b, it) => {
    const sample = el("span", "font-sample", "The quick brown fox")
    sample.style.fontFamily = `var(--sans-${it.id})`
    b.append(sample)
  })
  choicePicker($("#mono-picker"), MONOS, root["mono"] ?? "", (monoFont) => saveSettings({ monoFont }), (b, it) => {
    const sample = el("span", "font-sample mono", "const ok = (x) => x !== 0")
    sample.style.fontFamily = `var(--mono-${it.id})`
    b.append(sample)
  })
}

export const renderAppearance = () => {
  const s = settings()
  renderThemePicker($("#theme-picker"), s, (theme) => saveSettings({ theme }))
  renderThemeEditor(s)
  renderPickers()
  input("set-show-icons").checked = s.showIcons
  select("set-icon-pack").value = s.iconPack
  input("set-show-context").checked = showContext()
  $("#context-options").classList.toggle("collapsed", !showContext())
  select("set-context-limit").value = String(s.contextLimit)
  select("set-context-scale").value = String(s.contextScale)
  select("set-app-icon").value = s.appIcon
  renderWindow(s)
}

export const wireAppearance = () => {
  mountThemeEditor($("#theme-editor"))
  wireWindow()
  onToggle("set-show-icons", (showIcons) => saveSettings({ showIcons }).then(renderSidebar))
  onSelect("set-icon-pack", (v) => saveSettings({ iconPack: v as Settings["iconPack"] }).then(renderSidebar))
  onToggle("set-show-context", (showContext) => saveSettings({ showContext }).then(refreshContexts))
  onSelect("set-context-limit", (v) => saveSettings({ contextLimit: Number(v) }).then(refreshContexts))
  onSelect("set-context-scale", (v) => saveSettings({ contextScale: Number(v) }).then(refreshContexts))
  onSelect("set-app-icon", (v) => saveSettings({ appIcon: v as Settings["appIcon"] }))
}
