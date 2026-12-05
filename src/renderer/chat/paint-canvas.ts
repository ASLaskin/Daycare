// Drawing surface for the paint tool.

import type { Item, Point, Scene, Stroke, StrokeTool, TextId } from "./paint-scene.ts"
import { fontOf, LINE_HEIGHT, wrapText } from "./paint-text.ts"

export const CANVAS_WIDTH = 800
export const CANVAS_HEIGHT = 480

const PAPER = "#ffffff"
const INK = "#000000"
const WIDTHS: Record<StrokeTool, number> = { pen: 3, eraser: 20 }

// Sharp on retina; drawing uses logical canvas pixels
export const setupCanvas = (canvas: HTMLCanvasElement) => {
  const ratio = Math.max(1, Math.round(window.devicePixelRatio || 1))
  canvas.width = CANVAS_WIDTH * ratio
  canvas.height = CANVAS_HEIGHT * ratio
}

export const context = (canvas: HTMLCanvasElement) => {
  const ctx = canvas.getContext("2d")
  ctx?.setTransform(canvas.width / CANVAS_WIDTH, 0, 0, canvas.height / CANVAS_HEIGHT, 0, 0)
  return ctx
}

// Logical canvas position of a pointer event
export const pointAt = (canvas: HTMLCanvasElement, e: PointerEvent): Point => {
  const rect = canvas.getBoundingClientRect()
  return {
    x: ((e.clientX - rect.left) * CANVAS_WIDTH) / rect.width,
    y: ((e.clientY - rect.top) * CANVAS_HEIGHT) / rect.height,
  }
}

// Screen pixels per canvas pixel
export const displayScale = (canvas: HTMLCanvasElement) => canvas.getBoundingClientRect().width / CANVAS_WIDTH

const strokeStyle = (ctx: CanvasRenderingContext2D, tool: StrokeTool) => {
  ctx.strokeStyle = tool === "eraser" ? PAPER : INK
  ctx.fillStyle = ctx.strokeStyle
  ctx.lineWidth = WIDTHS[tool]
  ctx.lineCap = "round"
  ctx.lineJoin = "round"
}

export const strokeSegment = (canvas: HTMLCanvasElement, tool: StrokeTool, from: Point, to: Point) => {
  const ctx = context(canvas)
  if (!ctx) {
    return
  }
  strokeStyle(ctx, tool)
  ctx.beginPath()
  ctx.moveTo(from.x, from.y)
  ctx.lineTo(to.x, to.y)
  ctx.stroke()
}

const drawStroke = (ctx: CanvasRenderingContext2D, stroke: Stroke) => {
  const [first, ...rest] = stroke.points
  if (!first) {
    return
  }
  strokeStyle(ctx, stroke.tool)
  ctx.beginPath()
  ctx.moveTo(first.x, first.y)
  if (!rest.length) {
    ctx.lineTo(first.x + 0.01, first.y)
  }
  rest.forEach((p) => ctx.lineTo(p.x, p.y))
  ctx.stroke()
}

const drawItem = (ctx: CanvasRenderingContext2D, item: Item) => {
  if (item.kind === "stroke") {
    drawStroke(ctx, item)
    return
  }
  ctx.fillStyle = INK
  ctx.textBaseline = "top"
  const lines = wrapText(ctx, item)
  ctx.font = fontOf(item.size)
  lines.forEach((line, i) => ctx.fillText(line, item.at.x, item.at.y + i * item.size * LINE_HEIGHT))
}

// Redraws everything, leaving out the text being edited
export const renderScene = (canvas: HTMLCanvasElement, scene: Scene, hidden: TextId | null = null) => {
  const ctx = context(canvas)
  if (!ctx) {
    return
  }
  ctx.fillStyle = PAPER
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT)
  scene.filter((i) => i.kind !== "text" || i.id !== hidden).forEach((i) => drawItem(ctx, i))
}

export const canvasToPng = (canvas: HTMLCanvasElement): Promise<Blob | null> =>
  new Promise((resolve) => canvas.toBlob(resolve, "image/png"))
