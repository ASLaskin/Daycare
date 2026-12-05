// Paint toolbar: tools, text size, history and finish buttons.

import { el } from "../dom.ts"
import { button } from "./controls.ts"
import type { PaintTool } from "./paint-scene.ts"

export const TOOLS: ReadonlyArray<{ readonly id: PaintTool; readonly label: string; readonly key: string }> = [
  { id: "pen", label: "Pen", key: "p" },
  { id: "eraser", label: "Eraser", key: "e" },
  { id: "text", label: "Text", key: "t" },
]

export const TEXT_SIZE = { min: 12, max: 96, initial: 28 }

export interface PaintBarActions {
  readonly tool: (tool: PaintTool) => void
  readonly size: (size: number) => void
  readonly undo: () => void
  readonly redo: () => void
  readonly clear: () => void
  readonly cancel: () => void
  readonly done: () => void
}

const action = (cls: string, label: string, title: string, run: () => void) => {
  const b = button(cls, label)
  b.title = title
  b.addEventListener("click", run)
  return b
}

export const paintBar = (on: PaintBarActions) => {
  const toolButtons = TOOLS.map((t) => action("paint-tool", t.label, `${t.label} (${t.key.toUpperCase()})`, () => on.tool(t.id)))
  const tools = el("div", "paint-group")
  tools.append(...toolButtons)

  const slider = el("input", "range paint-size-range")
  slider.type = "range"
  slider.min = String(TEXT_SIZE.min)
  slider.max = String(TEXT_SIZE.max)
  slider.step = "2"
  slider.setAttribute("aria-label", "Text size")
  const value = el("span", "paint-size-value")
  slider.addEventListener("input", () => {
    value.textContent = slider.value
    on.size(Number(slider.value))
  })
  const size = el("label", "paint-size")
  size.append(el("span", null, "Text size"), slider, value)

  const undo = action("paint-action", "Undo", "Undo (⌘Z)", on.undo)
  const redo = action("paint-action", "Redo", "Redo (⇧⌘Z)", on.redo)
  const history = el("div", "paint-group")
  history.append(undo, redo)

  const finish = el("div", "paint-group")
  finish.append(
    action("paint-action", "Clear", "Clear the drawing", on.clear),
    action("paint-action", "Cancel", "Close without attaching (Esc)", on.cancel),
    action("paint-action paint-done", "Done", "Attach the drawing (⌘↩)", on.done),
  )

  const bar = el("div", "paint-bar")
  bar.append(tools, size, history, finish)

  return {
    bar,
    showTool: (tool: PaintTool) => toolButtons.forEach((b, i) => b.classList.toggle("active", TOOLS[i]?.id === tool)),
    showSize: (n: number) => {
      slider.value = String(n)
      value.textContent = String(n)
    },
    showHistory: (canUndo: boolean, canRedo: boolean) => {
      undo.disabled = !canUndo
      redo.disabled = !canRedo
    },
  }
}
