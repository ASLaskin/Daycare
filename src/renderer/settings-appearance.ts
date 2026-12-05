// Settings appearance panel.

import { type Settings, windowOpacityOf } from "../shared/settings.ts"
import { FONTS, MONOS, MOTIONS, setWindowOpacity } from "./appearance.ts"
import { $, el } from "./dom.ts"
import { choicePicker, input, onSelect, onToggle, segPicker, select } from "./fields.ts"
import { showContext } from "./context-meter.ts"
import { refreshContexts } from "./pane.ts"
import { renderSidebar } from "./sidebar.ts"
import { saveSettings, settings } from "./store.ts"
import { mountThemeEditor, renderThemeEditor } from "./theme/editor.ts"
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

const percent = (opacity: number) => Math.round(opacity * 100)

const renderWindow = (s: Settings) => {
  const opacity = windowOpacityOf(s)
  input("set-window-opacity").value = String(percent(opacity))
  $("#window-opacity-val").textContent = `${percent(opacity)}%`
  input("set-window-blur").checked = s.windowBlur
  input("set-window-blur").disabled = opacity >= 1
  $("#window-blur-row").classList.toggle("disabled", opacity >= 1)
}

const wireWindow = () => {
  const slider = input("set-window-opacity")
  slider.oninput = () => {
    setWindowOpacity(Number(slider.value) / 100)
    $("#window-opacity-val").textContent = `${slider.value}%`
  }
  slider.onchange = () => saveSettings({ windowOpacity: Number(slider.value) / 100 })
  onToggle("set-window-blur", (windowBlur) => saveSettings({ windowBlur }))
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
