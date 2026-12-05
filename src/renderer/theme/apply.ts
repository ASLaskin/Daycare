// Theme colours as CSS variables.

import { type Palette, paletteVars, schemeOf } from "../../shared/theme/palette.ts"
import { activeTheme, type ThemeState } from "../../shared/theme/themes.ts"
import { paintGlass } from "./glass.ts"

export const paintPalette = (node: HTMLElement, palette: Palette) =>
  paletteVars(palette).forEach(([name, value]) => node.style.setProperty(name, value))

const paintRoot = (palette: Palette) => {
  paintPalette(document.documentElement, palette)
  paintGlass(palette)
  document.documentElement.dataset["scheme"] = schemeOf(palette)
}

// Shows a palette live before it is saved
export const previewPalette = (palette: Palette) => paintRoot(palette)

export const applyTheme = (s: ThemeState) => {
  const theme = activeTheme(s)
  paintRoot(theme.palette)
  document.documentElement.dataset["theme"] = theme.id
}
