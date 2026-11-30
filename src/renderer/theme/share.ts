// Copy the active theme as JSON, or paste one in as a new preset.

import { Option } from "effect"
import { asThemeId } from "../../shared/ids.ts"
import { activeTheme, type ThemeState } from "../../shared/theme/themes.ts"
import { exportTheme, importTheme } from "../../shared/theme/transfer.ts"
import { el } from "../dom.ts"
import { settings } from "../store.ts"
import { toast } from "../toast.ts"
import { addImported, type ThemePatch } from "./edits.ts"

const PLACEHOLDER = '{ "name": "My theme", "palette": { "bg": "#000000", ... } }'

export const copyTheme = () => {
  const theme = activeTheme(settings())
  navigator.clipboard.writeText(exportTheme(theme.name, theme.palette)).then(
    () => toast(`Copied ${theme.name} as JSON`),
    () => toast("Could not copy to the clipboard"),
  )
}

const actionButton = (cls: string, text: string, onClick: () => void) => {
  const b = el("button", cls, text)
  b.type = "button"
  b.onclick = onClick
  return b
}

// Paste box shown by the Import button
export const mountImport = (edit: (change: (s: ThemeState) => ThemePatch) => void) => {
  const text = el("textarea", "theme-import-text")
  text.rows = 6
  text.spellcheck = false
  text.placeholder = PLACEHOLDER
  text.setAttribute("aria-label", "Theme JSON")
  const error = el("span", "hint theme-import-error")
  const node = el("div", "theme-import hidden")

  const close = () => {
    node.classList.add("hidden")
    text.value = ""
    error.textContent = ""
  }
  const open = () => {
    node.classList.remove("hidden")
    text.focus()
  }
  const submit = () => {
    const parsed = importTheme(text.value)
    if (Option.isNone(parsed)) {
      error.textContent = "That is not theme JSON. It needs a name and a palette."
      return
    }
    const { name, palette } = parsed.value
    edit((s) => addImported(s, asThemeId(`custom-${crypto.randomUUID()}`), name, palette))
    close()
  }

  text.onkeydown = (e) => {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      submit()
    }
    if (e.key === "Escape") {
      close()
    }
  }
  const actions = el("div", "inline-actions")
  actions.append(error, actionButton("ghost", "Cancel", close), actionButton("primary small", "Add theme", submit))
  node.append(text, actions)
  return { node, open }
}
