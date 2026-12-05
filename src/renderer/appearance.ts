import { windowOpacityOf } from "../shared/settings.ts"
import { settings } from "./store.ts"
import { applyTheme } from "./theme/apply.ts"

export const MOTIONS = [
  { id: "off", label: "Off" },
  { id: "fast", label: "Fast" },
  { id: "normal", label: "Normal" },
  { id: "slow", label: "Slow" },
] as const
export const FONTS = [
  { id: "system", label: "System", sub: "SF Pro, what the rest of the Mac uses" },
  { id: "inter", label: "Inter", sub: "A touch more open" },
  { id: "grotesk", label: "Space Grotesk", sub: "Quirky geometric, a little techy" },
  { id: "nunito", label: "Nunito", sub: "Soft and rounded" },
  { id: "fraunces", label: "Fraunces", sub: "Wonky old style serif" },
  { id: "mono", label: "Monospace", sub: "Your code font, everywhere" },
] as const
export const MONOS = [
  { id: "system", label: "SF Mono", sub: "The Mac system monospace" },
  { id: "jetbrains", label: "JetBrains Mono", sub: "Taller x-height" },
  { id: "fira", label: "Fira Code", sub: "Ligatures for arrows and operators" },
  { id: "plex", label: "IBM Plex Mono", sub: "Crisp, slightly typewriter" },
  { id: "space", label: "Space Mono", sub: "Retro futurist" },
  { id: "pixel", label: "VT323", sub: "Old CRT terminal pixels" },
] as const

export const SIDEBAR_WIDTH = 288

export const setWindowOpacity = (opacity: number) => document.documentElement.style.setProperty("--window-opacity", String(opacity))

export const applyAppearance = () => {
  const s = settings()
  const root = document.documentElement
  root.dataset["motion"] = s.motion
  root.dataset["font"] = s.font
  root.dataset["mono"] = s.monoFont
  root.style.setProperty("--sans", `var(--sans-${s.font})`)
  root.style.setProperty("--mono", `var(--mono-${s.monoFont})`)
  applyTheme(s)
  setWindowOpacity(windowOpacityOf(s))
  const w = s.sidebarWidth
  root.style.setProperty("--sidebar-w", `${w >= 200 ? Math.min(460, w) : SIDEBAR_WIDTH}px`)
}
