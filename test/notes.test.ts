// Notes shared through the hub: agent tools, push context, and user commands.

import { afterEach, expect, test } from "bun:test"
import { makeHub } from "../src/coordinator/hub.ts"
import type { LaunchOptions } from "../src/coordinator/provider.ts"
import { createSession } from "../src/coordinator/store.ts"
import type { HubEvent, StoredSession } from "../src/shared/coordinator.ts"
import { asDirPath, asSessionId } from "../src/shared/ids.ts"
import type { Json } from "../src/shared/json.ts"
import type { NotesListing } from "../src/shared/notes.ts"
import { sample, tempDb } from "./fixtures/store.ts"

const dbs: Array<ReturnType<typeof tempDb>> = []
afterEach(() => {
  dbs.splice(0).forEach((db) => db.remove())
})

const repo = asDirPath("/repo")
const other = asDirPath("/other")

const worker = (id: string, parent: string, cwd = repo): StoredSession => ({
  ...sample(id, "claude", "idle"),
  role: "worker",
  masterMode: false,
  parentId: asSessionId(parent),
  cwd,
})

// Master m with workers a and b in /repo; master n with worker c in /repo; plain p
const setup = () => {
  const db = tempDb()
  dbs.push(db)
  const conn = db.open()
  ;[
    { ...sample("m", "claude", "idle"), cwd: repo },
    worker("a", "m"),
    worker("b", "m"),
    { ...sample("n", "claude", "idle"), cwd: repo },
    worker("c", "n"),
    { ...sample("o", "claude", "idle"), cwd: other },
    { ...sample("p", "claude", "idle"), masterMode: false, cwd: repo },
  ].forEach((s) => createSession(conn, s))
  const launched = new Map<string, LaunchOptions>()
  const hub = makeHub(conn, (s, _update, options) => {
    launched.set(s.id, options)
    return { input: async () => {}, interrupt: () => {}, answer: () => false, close: async () => {} }
  })
  const events: Array<HubEvent> = []
  hub.observe((_, e) => events.push(e))
  const call = async (session: string, name: string, input: Json) => {
    const r = await hub.tool(asSessionId(session), name, input, new AbortController().signal)
    if ("error" in r) {
      throw new Error(r.error)
    }
    return r.result as { notes: ReadonlyArray<{ from: string; text: string; scope: string }> } & Record<string, Json>
  }
  const texts = async (session: string, input: Json = {}) => (await call(session, "read_notes", input)).notes.map((n) => `${n.from}: ${n.text}`)
  return { hub, call, texts, events, launched }
}

test("a worker's mission note reaches its master and siblings once, never itself or another mission", async () => {
  const { call, texts } = setup()
  expect(await call("a", "post_note", { text: "  auth lives in src/auth.ts " })).toMatchObject({ scope: "mission" })
  expect(await texts("a")).toEqual([])
  expect(await texts("b")).toEqual(["a: auth lives in src/auth.ts"])
  expect(await texts("b")).toEqual([])
  expect(await texts("b", { all: true })).toEqual(["a: auth lives in src/auth.ts"])
  expect(await texts("m")).toEqual(["a: auth lives in src/auth.ts"])
  expect(await texts("c")).toEqual([])
})

test("project notes reach later missions in the same folder only", async () => {
  const { call, texts } = setup()
  await call("a", "post_note", { text: "use bun, not npm", scope: "project" })
  expect(await texts("c")).toEqual(["a: use bun, not npm"])
  expect(await texts("n")).toEqual(["a: use bun, not npm"])
  expect(await texts("o")).toEqual([])
})

test("plain sessions, empty and oversized notes are refused", async () => {
  const { call } = setup()
  await expect(call("p", "post_note", { text: "x" })).rejects.toThrow("only masters and workers share notes")
  await expect(call("a", "post_note", { text: "   " })).rejects.toThrow("a note needs text")
  await expect(call("a", "post_note", { text: "x".repeat(2001) })).rejects.toThrow("limited to 2000 characters")
  await expect(call("a", "post_note", { text: 1 })).rejects.toThrow("bad arguments for post_note")
})

test("launches push unseen notes once, newest within the cap", async () => {
  const { hub, call, launched } = setup()
  hub.command({ method: "send", session: asSessionId("b"), text: "go", images: [], files: [] })
  const unread = launched.get("b")!.unreadNotes
  expect(unread()).toBeNull()
  await Promise.all(Array.from({ length: 22 }, (_, i) => call("a", "post_note", { text: `n${i}` })))
  const pushed = unread() ?? ""
  expect(pushed).toContain("- [mission] a: n21")
  expect(pushed).not.toContain("a: n1\n")
  expect(pushed).toContain("(2 older notes not shown; call read_notes with all: true)")
  expect(unread()).toBeNull()
})

test("the user adds, promotes and removes notes, and each change is announced", async () => {
  const { hub, texts, events } = setup()
  const list = () => hub.command({ method: "notes", mission: asSessionId("m"), project: repo })
  const listing = () => {
    const r = list()
    return "result" in r ? (r.result as NotesListing) : null
  }
  const added = hub.command({ method: "note-add", note: { scope: "mission", mission: asSessionId("m"), project: null, text: "ship by friday" } })
  const note = "result" in added ? (added.result as { id: number }).id : -1
  expect(await texts("a")).toEqual(["You: ship by friday"])
  expect(listing()?.mission.map((n) => n.text)).toEqual(["ship by friday"])

  hub.command({ method: "note-promote", note: note as never })
  expect(listing()).toMatchObject({ mission: [], project: [{ text: "ship by friday", scope: "project", project: repo }] })
  expect(await texts("c")).toEqual(["You: ship by friday"])

  hub.command({ method: "note-remove", note: note as never })
  expect(listing()).toEqual({ mission: [], project: [] })
  expect(events.filter((e) => e.kind === "notes")).toEqual([
    { kind: "notes", mission: asSessionId("m"), project: null },
    { kind: "notes", mission: asSessionId("m"), project: repo },
    { kind: "notes", mission: null, project: repo },
  ])
  expect(hub.command({ method: "note-add", note: { scope: "project", mission: null, project: null, text: "x" } })).toEqual({ error: "a project note needs a project" })
})

test("removing a master drops its mission notes but keeps project notes", async () => {
  const { hub, call } = setup()
  await call("a", "post_note", { text: "mission only" })
  await call("a", "post_note", { text: "for the folder", scope: "project" })
  hub.command({ method: "remove", session: asSessionId("m") })
  const r = hub.command({ method: "notes", mission: asSessionId("m"), project: repo })
  expect("result" in r ? (r.result as NotesListing) : null).toMatchObject({ mission: [], project: [{ text: "for the folder" }] })
})
