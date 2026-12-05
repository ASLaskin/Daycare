// Editable text box over the paint canvas: wraps, resizes and moves.

import { el } from "../dom.ts"
import { CANVAS_WIDTH, displayScale } from "./paint-canvas.ts"
import type { TextItem } from "./paint-scene.ts"
import { FONT_FAMILY, LINE_HEIGHT } from "./paint-text.ts"

const MIN_WIDTH = 40

export interface TextEditor {
  readonly item: () => TextItem
  readonly setSize: (size: number) => void
  readonly focus: () => void
  readonly layout: () => void
  // Removes the box and returns the final item
  readonly close: () => TextItem
}

interface Drag {
  readonly start: () => void
  readonly move: (dx: number, dy: number) => void
  readonly end: () => void
}

// Drags with pointer capture, reporting canvas pixel deltas
const dragHandle = (handle: HTMLElement, canvas: HTMLCanvasElement, drag: Drag) => {
  handle.addEventListener("pointerdown", (e) => {
    e.preventDefault()
    e.stopPropagation()
    handle.setPointerCapture(e.pointerId)
    drag.start()
    const scale = displayScale(canvas)
    const start = { x: e.clientX, y: e.clientY }
    const move = (ev: PointerEvent) => drag.move((ev.clientX - start.x) / scale, (ev.clientY - start.y) / scale)
    const up = () => {
      handle.removeEventListener("pointermove", move)
      handle.removeEventListener("pointerup", up)
      handle.removeEventListener("pointercancel", up)
      drag.end()
    }
    handle.addEventListener("pointermove", move)
    handle.addEventListener("pointerup", up)
    handle.addEventListener("pointercancel", up)
  })
}

export const openTextEditor = (stage: HTMLElement, canvas: HTMLCanvasElement, start: TextItem): TextEditor => {
  let item = start
  const box = el("div", "paint-text")
  const grip = el("div", "paint-text-grip")
  grip.title = "Drag to move"
  const area = el("textarea", "paint-text-area")
  area.rows = 1
  area.spellcheck = false
  area.value = item.text
  area.setAttribute("aria-label", "Text")
  const resize = el("div", "paint-text-resize")
  resize.title = "Drag to change the width"
  box.append(grip, area, resize)

  const layout = () => {
    const scale = displayScale(canvas)
    box.style.left = `${item.at.x * scale}px`
    box.style.top = `${item.at.y * scale}px`
    box.style.width = `${item.width * scale}px`
    area.style.font = `${item.size * scale}px/${LINE_HEIGHT} ${FONT_FAMILY}`
    area.style.height = "auto"
    area.style.height = `${area.scrollHeight}px`
  }

  area.addEventListener("input", () => {
    item = { ...item, text: area.value }
    layout()
  })

  let origin = item
  const remember = () => {
    origin = item
  }
  const refocus = () => area.focus()
  dragHandle(grip, canvas, {
    start: remember,
    move: (dx, dy) => {
      item = { ...item, at: { x: origin.at.x + dx, y: origin.at.y + dy } }
      layout()
    },
    end: refocus,
  })
  dragHandle(resize, canvas, {
    start: remember,
    move: (dx) => {
      item = { ...item, width: Math.min(CANVAS_WIDTH, Math.max(MIN_WIDTH, origin.width + dx)) }
      layout()
    },
    end: refocus,
  })

  stage.append(box)
  layout()
  area.focus()
  area.setSelectionRange(area.value.length, area.value.length)

  return {
    item: () => item,
    setSize: (size) => {
      item = { ...item, size }
      layout()
    },
    focus: () => area.focus(),
    layout,
    close: () => {
      box.remove()
      return item
    },
  }
}
