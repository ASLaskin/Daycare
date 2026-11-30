import { describe, expect, test } from "bun:test"
import { Option } from "effect"
import { GRAPHITE, SAKURA } from "../src/shared/theme/builtins.ts"
import { exportTheme, importTheme } from "../src/shared/theme/transfer.ts"

describe("theme transfer", () => {
  test("round trips an exported theme", () => {
    expect(importTheme(exportTheme("Sakura", SAKURA.palette))).toEqual(Option.some({ name: "Sakura", palette: SAKURA.palette }))
  })

  test("fills missing or invalid colours from Graphite", () => {
    const parsed = Option.getOrThrow(importTheme(JSON.stringify({ name: "Partial", palette: { bg: "#123456", text: "pink" } })))
    expect<string>(parsed.palette.bg).toBe("#123456")
    expect(parsed.palette.text).toBe(GRAPHITE.palette.text)
  })

  test("rejects text that is not a theme", () => {
    expect(Option.isNone(importTheme("not json"))).toBe(true)
    expect(Option.isNone(importTheme(JSON.stringify({ palette: {} })))).toBe(true)
  })
})
