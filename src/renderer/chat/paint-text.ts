// Text wrapping and hit testing on the paint canvas.

import type { Point, Scene, TextItem } from "./paint-scene.ts"

export const LINE_HEIGHT = 1.25
export const FONT_FAMILY = "-apple-system, BlinkMacSystemFont, system-ui, sans-serif"

export const fontOf = (size: number) => `${size}px ${FONT_FAMILY}`

// Breaks a word wider than the box into pieces that fit
const splitWord = (ctx: CanvasRenderingContext2D, word: string, width: number): ReadonlyArray<string> =>
  [...word].reduce<Array<string>>((pieces, ch) => {
    const last = pieces.at(-1) ?? ""
    if (last && ctx.measureText(last + ch).width > width) {
      return [...pieces, ch]
    }
    return [...pieces.slice(0, -1), last + ch]
  }, [])

const wrapParagraph = (ctx: CanvasRenderingContext2D, paragraph: string, width: number): ReadonlyArray<string> => {
  const words = paragraph.split(/(?<=\s)/)
  const lines = words.reduce<Array<string>>((acc, word) => {
    const last = acc.at(-1) ?? ""
    if (!last || ctx.measureText((last + word).trimEnd()).width <= width) {
      return [...acc.slice(0, -1), last + word]
    }
    return [...acc, word]
  }, [])
  return (lines.length ? lines : [""]).flatMap((line) => (ctx.measureText(line.trimEnd()).width > width ? splitWord(ctx, line.trimEnd(), width) : [line.trimEnd()]))
}

export const wrapText = (ctx: CanvasRenderingContext2D, item: TextItem): ReadonlyArray<string> => {
  ctx.font = fontOf(item.size)
  return item.text.split("\n").flatMap((p) => wrapParagraph(ctx, p, item.width))
}

export const textHeight = (ctx: CanvasRenderingContext2D, item: TextItem) => wrapText(ctx, item).length * item.size * LINE_HEIGHT

// Topmost text item under the point
export const textAt = (ctx: CanvasRenderingContext2D, scene: Scene, at: Point): TextItem | null =>
  scene
    .filter((i): i is TextItem => i.kind === "text")
    .reverse()
    .find((t) => at.x >= t.at.x && at.x <= t.at.x + t.width && at.y >= t.at.y && at.y <= t.at.y + textHeight(ctx, t)) ?? null
