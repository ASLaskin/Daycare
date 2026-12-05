import { describe, expect, test } from "bun:test"
import { glassLayers, glassVars } from "../src/shared/theme/glass.ts"
import { GRAPHITE } from "../src/shared/theme/builtins.ts"

const vars = (layers: Parameters<typeof glassVars>[1]) => Object.fromEntries(glassVars(GRAPHITE.palette, layers))

describe("glassLayers", () => {
  test("uniform keeps the base at the opacity and panels as a light tint", () => {
    expect(glassLayers("uniform", 0.6, 0.2)).toMatchObject({ root: 0.6, panel: 0.2, well: 0.1 })
  })

  test("floating panels carry the opacity and leave the base almost clear", () => {
    const layers = glassLayers("panels", 0.6, 0.2)
    expect(layers.panel).toBe(0.6)
    expect(layers.root).toBeCloseTo(0.18)
  })

  test("clear draws no panel fill", () => {
    expect(glassLayers("clear", 0.5, 0.4)).toMatchObject({ root: 0.5, panel: 0, well: 0 })
  })
})

describe("glassVars", () => {
  test("a solid window paints the plain background and no glass tokens", () => {
    const solid = vars(null)
    expect(solid["--root-bg"]).toBe(GRAPHITE.palette.bg)
    expect(solid["--panel-glass"]).toBeUndefined()
  })

  test("a see through window keeps solid tokens for popovers and adds rgba glass tokens", () => {
    const glass = vars(glassLayers("uniform", 0.5, 0.2))
    expect(glass["--panel-solid"]).toBe(GRAPHITE.palette.panel)
    expect(glass["--root-bg"]).toMatch(/^rgba\(\d+, \d+, \d+, 0\.5\)$/)
    expect(glass["--panel-glass"]).toMatch(/, 0\.2\)$/)
  })
})
