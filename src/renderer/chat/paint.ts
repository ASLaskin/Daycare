// Paint mode: a drawing editor that attaches its PNG like an uploaded image.

import { el } from "../dom.ts"
import { toast } from "../toast.ts"
import { addFiles } from "./attachments.ts"
import { paintBar, TEXT_SIZE, TOOLS } from "./paint-bar.ts"
import { CANVAS_WIDTH, canvasToPng, context, pointAt, renderScene, setupCanvas, strokeSegment } from "./paint-canvas.ts"
import { openTextEditor, type TextEditor } from "./paint-editor.ts"
import {
  commit,
  emptyHistory,
  type History,
  newTextId,
  type PaintTool,
  type Point,
  putText,
  redo,
  sameText,
  type Scene,
  type StrokeTool,
  type TextItem,
  undo,
} from "./paint-scene.ts"
import { textAt } from "./paint-text.ts"
import type { ChatSession } from "./types.ts"

const NEW_TEXT_WIDTH = 320
// Pointer travel below this is a click, not a drag
const CLICK_SLOP = 3

interface Editing {
  readonly editor: TextEditor
  // Null for a box that is not in the scene yet
  readonly original: TextItem | null
}

type Gesture =
  | { readonly kind: "stroke"; readonly tool: StrokeTool; readonly points: Array<Point> }
  | { readonly kind: "move"; readonly item: TextItem; readonly from: Point; moved: Point | null }

const isMod = (e: KeyboardEvent) => e.metaKey || e.ctrlKey

const movedText = (g: Extract<Gesture, { kind: "move" }>): TextItem =>
  g.moved ? { ...g.item, at: { x: g.item.at.x + g.moved.x - g.from.x, y: g.item.at.y + g.moved.y - g.from.y } } : g.item

export const openPaint = (s: ChatSession) => {
  const overlay = el("div", "paint")
  overlay.tabIndex = -1
  const card = el("div", "paint-card")
  const canvas = el("canvas", "paint-canvas")
  setupCanvas(canvas)
  const stage = el("div", "paint-stage")
  stage.append(canvas)

  let history: History = emptyHistory
  let tool: PaintTool = "pen"
  let textSize = TEXT_SIZE.initial
  let editing: Editing | null = null
  let gesture: Gesture | null = null

  const scene = (): Scene => history.present

  const redraw = () => {
    const hidden = editing ? editing.editor.item().id : null
    const drag = gesture?.kind === "move" ? movedText(gesture) : null
    renderScene(canvas, drag ? putText(scene(), drag) : scene(), hidden)
    bar.showHistory(history.past.length > 0, history.future.length > 0)
  }

  const apply = (next: History) => {
    history = next
    redraw()
  }

  const finishText = () => {
    if (!editing) {
      return
    }
    const { editor, original } = editing
    editing = null
    const item = editor.close()
    const unchanged = original !== null && sameText(original, item)
    apply(unchanged ? history : commit(history, putText(scene(), item)))
    overlay.focus()
  }

  const editText = (item: TextItem, original: TextItem | null) => {
    finishText()
    textSize = item.size
    bar.showSize(textSize)
    editing = { editor: openTextEditor(stage, canvas, item), original }
    redraw()
  }

  const setTool = (next: PaintTool) => {
    finishText()
    tool = next
    bar.showTool(tool)
    canvas.dataset["tool"] = tool
  }

  const close = () => {
    window.removeEventListener("keydown", onKey, true)
    resizeWatch.disconnect()
    overlay.remove()
    s.input.focus()
  }

  const done = async () => {
    finishText()
    const blob = await canvasToPng(canvas)
    if (!blob) {
      toast("Could not save the drawing.")
      return
    }
    close()
    await addFiles(s, [new File([blob], "drawing.png", { type: "image/png" })])
  }

  const step = (move: (h: History) => History) => {
    finishText()
    apply(move(history))
  }

  const bar = paintBar({
    tool: setTool,
    size: (size) => {
      textSize = size
      editing?.editor.setSize(size)
      editing?.editor.focus()
    },
    undo: () => step(undo),
    redo: () => step(redo),
    clear: () => step((h) => (h.present.length ? commit(h, []) : h)),
    cancel: close,
    done: () => void done(),
  })

  // Paint mode owns the keyboard: app shortcuts and the prompt never see keys
  const onKey = (e: KeyboardEvent) => {
    e.stopPropagation()
    if (isMod(e) && e.key === "Enter") {
      e.preventDefault()
      void done()
      return
    }
    if (editing && e.target instanceof HTMLTextAreaElement) {
      if (e.key === "Escape" || (e.key === "Enter" && !e.shiftKey)) {
        e.preventDefault()
        finishText()
      }
      return
    }
    const key = e.key.toLowerCase()
    if (isMod(e) && (key === "z" || key === "y")) {
      e.preventDefault()
      step(key === "y" || e.shiftKey ? redo : undo)
      return
    }
    if (e.key === "Escape") {
      e.preventDefault()
      close()
      return
    }
    const picked = !isMod(e) && !e.altKey ? TOOLS.find((t) => t.key === key) : undefined
    if (picked && !(e.target instanceof HTMLInputElement)) {
      e.preventDefault()
      setTool(picked.id)
    }
  }

  canvas.addEventListener("pointerdown", (e) => {
    e.preventDefault()
    const at = pointAt(canvas, e)
    if (editing) {
      finishText()
      return
    }
    canvas.setPointerCapture(e.pointerId)
    if (tool !== "text") {
      gesture = { kind: "stroke", tool, points: [at] }
      strokeSegment(canvas, tool, at, at)
      return
    }
    const ctx = context(canvas)
    const hit = ctx ? textAt(ctx, scene(), at) : null
    if (hit) {
      gesture = { kind: "move", item: hit, from: at, moved: null }
      return
    }
    const width = Math.max(80, Math.min(NEW_TEXT_WIDTH, CANVAS_WIDTH - at.x - 8))
    editText({ kind: "text", id: newTextId(), at, width, size: textSize, text: "" }, null)
  })

  canvas.addEventListener("pointermove", (e) => {
    if (!gesture) {
      return
    }
    const at = pointAt(canvas, e)
    if (gesture.kind === "stroke") {
      const last = gesture.points.at(-1) ?? at
      strokeSegment(canvas, gesture.tool, last, at)
      gesture.points.push(at)
      return
    }
    if (gesture.moved || Math.hypot(at.x - gesture.from.x, at.y - gesture.from.y) > CLICK_SLOP) {
      gesture.moved = at
      redraw()
    }
  })

  const endGesture = () => {
    const g = gesture
    gesture = null
    if (!g) {
      return
    }
    if (g.kind === "stroke") {
      apply(commit(history, [...scene(), { kind: "stroke", tool: g.tool, points: g.points }]))
      return
    }
    if (!g.moved) {
      editText(g.item, g.item)
      return
    }
    apply(commit(history, putText(scene(), movedText(g))))
  }
  canvas.addEventListener("pointerup", endGesture)
  canvas.addEventListener("pointercancel", endGesture)

  const resizeWatch = new ResizeObserver(() => editing?.editor.layout())
  resizeWatch.observe(canvas)

  card.append(bar.bar, stage)
  overlay.append(card)
  document.body.append(overlay)
  window.addEventListener("keydown", onKey, true)
  setTool("pen")
  bar.showSize(textSize)
  redraw()
  overlay.focus()
}
