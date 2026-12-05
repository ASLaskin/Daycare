// Window see through surfaces, repainted with each palette.

import { type GlassStyle, glassLayers, glassVars } from "../../shared/theme/glass.ts"
import type { Palette } from "../../shared/theme/palette.ts"

interface GlassConfig {
  readonly style: GlassStyle
  readonly opacity: number
  readonly tint: number
}

let config: GlassConfig = { style: "uniform", opacity: 1, tint: 0 }
let lastPalette: Palette | null = null

export const paintGlass = (palette: Palette | null = lastPalette) => {
  lastPalette = palette
  if (!palette) {
    return
  }
  const root = document.documentElement
  const glass = config.opacity < 1
  glassVars(palette, glass ? glassLayers(config.style, config.opacity, config.tint) : null).forEach(([name, value]) => root.style.setProperty(name, value))
  root.toggleAttribute("data-glass", glass)
}

// Live preview while a slider moves
export const setGlass = (next: Partial<GlassConfig>) => {
  config = { ...config, ...next }
  paintGlass()
}
