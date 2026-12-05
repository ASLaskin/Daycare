// Drawing as a list of items, with undo and redo.

export interface Point {
  readonly x: number
  readonly y: number
}

export type StrokeTool = "pen" | "eraser"
export type PaintTool = StrokeTool | "text"

export type TextId = number & { readonly __brand: "TextId" }

export interface Stroke {
  readonly kind: "stroke"
  readonly tool: StrokeTool
  readonly points: ReadonlyArray<Point>
}

// Top left corner, wrapped to width; sizes in canvas pixels
export interface TextItem {
  readonly kind: "text"
  readonly id: TextId
  readonly at: Point
  readonly width: number
  readonly size: number
  readonly text: string
}

export type Item = Stroke | TextItem
export type Scene = ReadonlyArray<Item>

export interface History {
  readonly past: ReadonlyArray<Scene>
  readonly present: Scene
  readonly future: ReadonlyArray<Scene>
}

export const emptyHistory: History = { past: [], present: [], future: [] }

let nextTextId = 1
export const newTextId = () => nextTextId++ as TextId

export const commit = (h: History, next: Scene): History => (next === h.present ? h : { past: [...h.past, h.present], present: next, future: [] })

export const undo = (h: History): History => {
  const prev = h.past.at(-1)
  if (!prev) {
    return h
  }
  return { past: h.past.slice(0, -1), present: prev, future: [h.present, ...h.future] }
}

export const redo = (h: History): History => {
  const [next, ...rest] = h.future
  if (!next) {
    return h
  }
  return { past: [...h.past, h.present], present: next, future: rest }
}

// Replaces the text item, appends it when new, drops it when empty
export const putText = (scene: Scene, item: TextItem): Scene => {
  const exists = scene.some((i) => i.kind === "text" && i.id === item.id)
  const keep = item.text.trim() !== ""
  if (!exists) {
    return keep ? [...scene, item] : scene
  }
  return scene.flatMap((i) => {
    if (i.kind !== "text" || i.id !== item.id) {
      return [i]
    }
    return keep ? [item] : []
  })
}

export const sameText = (a: TextItem, b: TextItem) =>
  a.text === b.text && a.size === b.size && a.width === b.width && a.at.x === b.at.x && a.at.y === b.at.y
