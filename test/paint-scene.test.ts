import { describe, expect, test } from "bun:test"
import { commit, emptyHistory, newTextId, putText, redo, type Stroke, type TextItem, undo } from "../src/renderer/chat/paint-scene.ts"

const stroke: Stroke = { kind: "stroke", tool: "pen", points: [{ x: 1, y: 1 }] }
const text = (value: string): TextItem => ({ kind: "text", id: newTextId(), at: { x: 0, y: 0 }, width: 100, size: 24, text: value })

describe("paint history", () => {
  test("undo and redo step through commits, and a new commit drops the redo stack", () => {
    const one = commit(emptyHistory, [stroke])
    const two = commit(one, [stroke, stroke])
    expect(undo(two).present).toEqual([stroke])
    expect(redo(undo(two)).present).toEqual([stroke, stroke])
    expect(commit(undo(two), []).future).toEqual([])
  })

  test("undo and redo at either end change nothing", () => {
    expect(undo(emptyHistory)).toBe(emptyHistory)
    expect(redo(emptyHistory)).toBe(emptyHistory)
  })
})

describe("putText", () => {
  test("appends new text, replaces edited text and drops emptied text", () => {
    const hello = text("hello")
    const added = putText([stroke], hello)
    expect(added).toEqual([stroke, hello])
    expect(putText(added, { ...hello, size: 40 })).toEqual([stroke, { ...hello, size: 40 }])
    expect(putText(added, { ...hello, text: "  " })).toEqual([stroke])
  })

  test("a new empty box is not added", () => {
    expect(putText([stroke], text(""))).toEqual([stroke])
  })
})
