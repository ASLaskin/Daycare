// See through window surfaces: one base layer, panels as tints over it.

import type { HexColor } from "./color.ts"
import type { Palette } from "./palette.ts"

export type GlassStyle = "uniform" | "panels" | "clear"

// Alpha of each surface, 0 to 1
export interface GlassLayers {
  readonly root: number
  readonly panel: number
  readonly panel2: number
  readonly panel3: number
  // Inputs, code blocks and the composer
  readonly well: number
}

const clamp = (v: number) => Math.min(1, Math.max(0, v))

const raised = (tint: number) => ({ panel2: clamp(tint + 0.1), panel3: clamp(tint + 0.2) })

export const glassLayers = (style: GlassStyle, opacity: number, tint: number): GlassLayers => {
  switch (style) {
    case "uniform":
      return { root: opacity, panel: tint, ...raised(tint), well: tint / 2 }
    case "panels":
      return { root: opacity * 0.3, panel: opacity, ...raised(tint), well: tint / 2 }
    case "clear":
      return { root: opacity, panel: 0, ...raised(tint / 2), well: 0 }
  }
}

const rgba = (hex: HexColor, alpha: number) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
  return `rgba(${r}, ${g}, ${b}, ${Math.round(clamp(alpha) * 1000) / 1000})`
}

// Solid and glass variants of the surface colours; null layers means solid
export const glassVars = (palette: Palette, layers: GlassLayers | null): ReadonlyArray<readonly [string, string]> => {
  const solid: ReadonlyArray<readonly [string, string]> = [
    ["--bg-solid", palette.bg],
    ["--panel-solid", palette.panel],
    ["--panel-2-solid", palette["panel-2"]],
    ["--panel-3-solid", palette["panel-3"]],
  ]
  if (!layers) {
    return [...solid, ["--root-bg", palette.bg]]
  }
  return [
    ...solid,
    ["--root-bg", rgba(palette.bg, layers.root)],
    ["--bg-glass", rgba(palette.bg, layers.well)],
    ["--panel-glass", rgba(palette.panel, layers.panel)],
    ["--panel-2-glass", rgba(palette["panel-2"], layers.panel2)],
    ["--panel-3-glass", rgba(palette["panel-3"], layers.panel3)],
  ]
}
