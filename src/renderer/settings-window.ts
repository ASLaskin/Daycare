// Settings window card: opacity, see through style, tint and blur.

import { type Settings, windowOpacityOf, windowTintOf } from "../shared/settings.ts"
import type { GlassStyle } from "../shared/theme/glass.ts"
import { $ } from "./dom.ts"
import { input, onSelect, segPicker, select } from "./fields.ts"
import { saveSettings } from "./store.ts"
import { setGlass } from "./theme/glass.ts"

const STYLES: ReadonlyArray<{ readonly id: GlassStyle; readonly label: string; readonly hint: string }> = [
  { id: "uniform", label: "Uniform", hint: "One even layer across the whole window, like a terminal. Panels are a light tint on top." },
  { id: "panels", label: "Floating panels", hint: "Sidebar and sessions keep the opacity; the gaps between them are almost clear." },
  { id: "clear", label: "Clear", hint: "Everything at the same opacity, with panels marked only by their borders." },
]

const percent = (fraction: number) => Math.round(fraction * 100)

export const renderWindow = (s: Settings) => {
  const opacity = windowOpacityOf(s)
  const tint = windowTintOf(s)
  input("set-window-opacity").value = String(percent(opacity))
  $("#window-opacity-val").textContent = `${percent(opacity)}%`
  input("set-window-tint").value = String(percent(tint))
  $("#window-tint-val").textContent = `${percent(tint)}%`
  segPicker($("#window-style-picker"), STYLES, s.windowStyle, (windowStyle) => saveSettings({ windowStyle }))
  $("#window-style-hint").textContent = STYLES.find((st) => st.id === s.windowStyle)?.hint ?? ""
  select("set-window-material").value = s.windowMaterial
  $("#window-glass-options").classList.toggle("disabled", opacity >= 1)
}

// Previews on drag, saves on release
const wireSlider = (id: string, valueId: string, preview: (fraction: number) => void, save: (fraction: number) => void) => {
  const slider = input(id)
  slider.oninput = () => {
    $(valueId).textContent = `${slider.value}%`
    preview(Number(slider.value) / 100)
  }
  slider.onchange = () => save(Number(slider.value) / 100)
}

export const wireWindow = () => {
  wireSlider(
    "set-window-opacity",
    "#window-opacity-val",
    (opacity) => {
      setGlass({ opacity })
      $("#window-glass-options").classList.toggle("disabled", opacity >= 1)
    },
    (windowOpacity) => saveSettings({ windowOpacity }),
  )
  wireSlider("set-window-tint", "#window-tint-val", (tint) => setGlass({ tint }), (windowTint) => saveSettings({ windowTint }))
  onSelect("set-window-material", (v) => saveSettings({ windowMaterial: v as Settings["windowMaterial"] }))
}
