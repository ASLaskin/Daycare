// Settings search: finds options in every tab and jumps to them.

import { $, el } from "./dom.ts"
import { type Panel, type PanelInfo, PANELS, panelRoot } from "./settings-panels.ts"

const LIMIT = 40

interface Entry {
  readonly panel: PanelInfo
  readonly label: string
  readonly detail: string
  readonly target: HTMLElement
}

type Jump = (panel: Panel, target: HTMLElement) => void

const textOf = (node: Element | null) => node?.textContent?.replace(/\s+/g, " ").trim() ?? ""

// Label text without the control inside it
const ownText = (node: Element) =>
  [...node.childNodes]
    .filter((n) => n.nodeType === Node.TEXT_NODE)
    .map((n) => n.textContent ?? "")
    .join(" ")
    .replace(/\s+/g, " ")
    .trim()

const collect = (root: HTMLElement, selector: string, read: (node: HTMLElement) => { label: string; detail: string }) =>
  [...root.querySelectorAll<HTMLElement>(selector)].map((target) => ({ ...read(target), target }))

const entriesOf = (panel: PanelInfo): ReadonlyArray<Entry> => {
  const root = panelRoot(panel.id)
  if (!root) {
    return []
  }
  const found = [
    { label: panel.label, detail: "", target: root },
    ...collect(root, ".card", (card) => ({ label: textOf(card.querySelector(".card-title")), detail: textOf(card.querySelector(":scope > .hint")) })),
    ...collect(root, ".toggle-row, .shortcut-row", (row) => ({ label: textOf(row.querySelector(".toggle-label")), detail: textOf(row.querySelector(".hint")) })),
    ...collect(root, ".field-grid > label, .slider-field", (label) => ({ label: ownText(label), detail: "" })),
  ]
  return found.filter((e) => e.label).map((e) => ({ ...e, panel }))
}

// Lower is better; null when a word is missing
const rank = (entry: Entry, query: string, words: ReadonlyArray<string>) => {
  const label = entry.label.toLowerCase()
  const haystack = `${label} ${entry.detail.toLowerCase()} ${entry.panel.label.toLowerCase()}`
  if (!words.every((w) => haystack.includes(w))) {
    return null
  }
  if (label.startsWith(query)) {
    return 0
  }
  return words.every((w) => label.includes(w)) ? 1 : 2
}

const search = (query: string): ReadonlyArray<Entry> => {
  const q = query.trim().toLowerCase()
  const words = q.split(/\s+/).filter(Boolean)
  return PANELS.flatMap(entriesOf)
    .map((entry, order) => ({ entry, order, score: rank(entry, q, words) }))
    .filter((r): r is { entry: Entry; order: number; score: number } => r.score !== null)
    .sort((a, b) => a.score - b.score || a.order - b.order)
    .slice(0, LIMIT)
    .map((r) => r.entry)
}

const resultButton = (entry: Entry, active: boolean, pick: () => void) => {
  const b = el("button", active ? "settings-result active" : "settings-result")
  b.type = "button"
  b.setAttribute("role", "option")
  b.setAttribute("aria-selected", String(active))
  b.append(el("span", "settings-result-label", entry.label), el("span", "settings-result-panel", entry.panel.label))
  if (entry.detail) {
    b.title = entry.detail
  }
  b.onmousedown = (e) => e.preventDefault()
  b.onclick = pick
  return b
}

export const initSettingsSearch = (jump: Jump) => {
  const input = $<HTMLInputElement>("#settings-search")
  const results = $("#settings-results")
  const tabs = $("#settings-tabs")
  let found: ReadonlyArray<Entry> = []
  let active = 0

  const pick = (entry: Entry) => jump(entry.panel.id, entry.target)

  const paint = () => {
    const searching = input.value.trim() !== ""
    tabs.classList.toggle("hidden", searching)
    results.classList.toggle("hidden", !searching)
    if (!searching) {
      results.replaceChildren()
      return
    }
    if (!found.length) {
      results.replaceChildren(el("div", "settings-no-results", "No matching settings"))
      return
    }
    results.replaceChildren(...found.map((entry, i) => resultButton(entry, i === active, () => pick(entry))))
    results.children[active]?.scrollIntoView({ block: "nearest" })
  }

  const refresh = () => {
    found = input.value.trim() ? search(input.value) : []
    active = 0
    paint()
  }

  const step = (by: number) => {
    if (!found.length) {
      return
    }
    active = (active + by + found.length) % found.length
    paint()
  }

  input.addEventListener("input", refresh)
  input.addEventListener("keydown", (e) => {
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault()
        step(1)
        return
      case "ArrowUp":
        e.preventDefault()
        step(-1)
        return
      case "Enter": {
        e.preventDefault()
        const entry = found[active]
        if (entry) {
          pick(entry)
        }
        return
      }
    }
  })

  return {
    focus: () => input.focus(),
    // True when there was a query to clear
    clear: () => {
      if (!input.value) {
        return false
      }
      input.value = ""
      refresh()
      return true
    },
  }
}
