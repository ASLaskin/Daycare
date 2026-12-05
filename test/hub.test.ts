// Hub ownership: approvals, ordered events, subscribers and recovery.

import { afterEach, expect, test } from "bun:test"
import fs from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { loadHistory, record } from "../src/coordinator/history.ts"
import { type Launch, makeHub, type Subscriber } from "../src/coordinator/hub.ts"
import type { Answer, ProviderUpdate } from "../src/coordinator/provider.ts"
import { createSession } from "../src/coordinator/store.ts"
import { DEFAULT_ACCOUNT } from "../src/shared/accounts.ts"
import type { ChatEvent } from "../src/shared/chat.ts"
import type { ServerMessage, SessionState } from "../src/shared/coordinator.ts"
import { asNativeId } from "../src/shared/coordinator.ts"
import { asAccountId, asDirPath, asFilePath, asRequestId, asSessionId, asTaskId, asToolUseId } from "../src/shared/ids.ts"
import { asBase64 } from "../src/shared/images.ts"
import { obj, str } from "../src/shared/json.ts"
import { sample, tempDb } from "./fixtures/store.ts"

const id = asSessionId("s")
const dbs: Array<ReturnType<typeof tempDb>> = []
const dirs: Array<string> = []
afterEach(() => {
  dbs.splice(0).forEach((db) => db.remove())
  dirs.splice(0).forEach((d) => fs.rmSync(d, { recursive: true, force: true }))
})

// Fake providers: each launch records its inputs and answers and exposes its update callback
const fakeLaunch = () => {
  const launches: Array<{ inputs: Array<string>; answers: Array<Answer>; models: Array<string>; efforts: Array<string>; closed: boolean; update: (u: ProviderUpdate) => void }> = []
  const launch: Launch = (_session, update) => {
    const p = { inputs: new Array<string>(), answers: new Array<Answer>(), models: new Array<string>(), efforts: new Array<string>(), closed: false, update }
    launches.push(p)
    return {
      input: async (text) => {
        p.inputs.push(text)
      },
      interrupt: () => {},
      setModel: async (model) => {
        p.models.push(model)
      },
      setEffort: async (effort) => {
        p.efforts.push(effort)
      },
      answer: (_request, answer) => {
        if (!["accept", "decline"].includes(answer.choice)) {
          return false
        }
        p.answers.push(answer)
        return true
      },
      close: async () => {
        p.closed = true
      },
    }
  }
  return { launch, launches }
}

const setup = (state: SessionState = "idle") => {
  const db = tempDb()
  dbs.push(db)
  const conn = db.open()
  createSession(conn, { ...sample("s", "claude", state), nativeId: asNativeId("n") })
  const fake = fakeLaunch()
  const hub = makeHub(conn, fake.launch)
  return { conn, hub, fake }
}

const permission = (request: string): ChatEvent => ({
  kind: "permission",
  requestId: asRequestId(request),
  toolUseId: null,
  name: "Bash",
  title: "Bash",
  input: {},
  description: "",
  suggestions: [],
  requiresUserInteraction: false,
})

const approval = (update: (u: ProviderUpdate) => void, request: string) =>
  update({ type: "approval", request: asRequestId(request), choices: ["accept", "decline"], event: permission(request) })

const answer = (hub: ReturnType<typeof makeHub>, request: string, choice: string) =>
  hub.command({ method: "answer", session: id, request: asRequestId(request), choice })

// Running session with one launched fake provider
const running = () => {
  const ctx = setup()
  expect(ctx.hub.command({ method: "send", session: id, text: "go", images: [], files: [] })).toEqual({ result: { accepted: "coordinator", entry: 1 } })
  const provider = ctx.fake.launches[0]
  if (!provider) {
    throw new Error("no provider launched")
  }
  return { ...ctx, provider }
}

test("send launches once, hands over input and answers with coordinator acceptance only", () => {
  const { hub, fake, provider } = running()
  hub.command({ method: "send", session: id, text: "again", images: [], files: [] })
  expect(fake.launches.length).toBe(1)
  expect(provider.inputs).toEqual(["go", "again"])
})

test("the first valid answer wins", () => {
  const { hub, provider } = running()
  approval(provider.update, "r")
  expect(answer(hub, "r", "maybe")).toEqual({ error: "maybe is not an offered choice" })
  expect(answer(hub, "r", "decline")).toEqual({ result: {} })
  expect(answer(hub, "r", "accept")).toEqual({ error: "approval is not pending" })
  expect(provider.answers).toEqual([{ choice: "decline" }])
})

test("approvals outlive the turn but not the provider", () => {
  const { hub, provider } = running()
  approval(provider.update, "background")
  provider.update({ type: "event", event: { kind: "turn-end", isError: false, stopReason: null, costUsd: 0, contextTokens: 0, numTurns: null, durationMs: null, text: "" } })
  expect(answer(hub, "background", "accept")).toEqual({ result: {} })
  approval(provider.update, "r")
  provider.update({ type: "exited" })
  expect(answer(hub, "r", "accept")).toEqual({ error: "approval is not pending" })
  const snapshot = hub.subscribe(() => true)
  expect(snapshot.sessions[0]?.state).toBe("idle")
  expect(snapshot.sessions[0]?.live).toBe(false)
})

test("subscribers get a snapshot, then every later event in order", () => {
  const { hub, provider } = running()
  provider.update({ type: "event", event: { kind: "text", block: "b", text: "before" } })
  approval(provider.update, "r")
  const received: Array<ServerMessage> = []
  const snapshot = hub.subscribe((msg) => received.push(msg) > 0)
  const history = snapshot.history[id]
  expect(history && "events" in history ? history.events.map((e) => e.kind) : null).toEqual(["user", "text", "permission"])
  expect(snapshot.approvals.map((a) => a.request)).toEqual([asRequestId("r")])
  provider.update({ type: "event", event: { kind: "text", block: "c", text: "after" } })
  expect(received[0]).toEqual({ type: "event", seq: snapshot.seq + 1, event: { kind: "chat", session: id, entry: 4, event: { kind: "text", block: "c", text: "after" } } })
})

test("a subscriber that can take no more is dropped", () => {
  const { hub, provider } = running()
  let calls = 0
  const full: Subscriber = () => {
    calls += 1
    return false
  }
  hub.subscribe(full)
  provider.update({ type: "event", event: { kind: "rate-limit", percent: 1 } })
  provider.update({ type: "event", event: { kind: "rate-limit", percent: 2 } })
  expect(calls).toBe(1)
})

test("history is recorded under the provider's run", () => {
  const { conn, provider } = running()
  provider.update({ type: "event", event: { kind: "text-delta", block: "m1:0", text: "Hel" } })
  const scopes = conn.query<{ scope: number }, []>("SELECT DISTINCT scope FROM history").all()
  expect(scopes).toEqual([{ scope: 1 }])
  expect(loadHistory(conn, id)).toEqual({ evicted: false, events: [{ kind: "user", text: "go", images: [], omittedImages: 0, files: [] }, { kind: "text-delta", block: "m1:0", text: "Hel" }] })
})

test("closing stops the provider, withdraws approvals and refuses input", () => {
  const { hub, provider } = running()
  approval(provider.update, "r")
  expect(hub.command({ method: "close", session: id })).toEqual({ result: {} })
  expect(provider.closed).toBe(true)
  expect(hub.subscribe(() => true).approvals).toEqual([])
  expect(hub.command({ method: "send", session: id, text: "more", images: [], files: [] })).toEqual({ error: "session is closed" })
})

test("restart restores records as interrupted without launching providers", () => {
  const { hub, fake } = setup("running")
  const snapshot = hub.subscribe(() => true)
  expect(snapshot.sessions.map((s) => [s.state, s.live])).toEqual([["interrupted", false]])
  expect(fake.launches).toEqual([])
})

test("a codex session starts without a native id and stores the reported one before update returns", () => {
  const { conn, hub, fake } = setup()
  const created = hub.command({ method: "create", provider: "codex", cwd: sample("x", "codex", "idle").cwd, prompt: "go", model: null, effort: null, permissionMode: "default", accountId: DEFAULT_ACCOUNT, configDir: null })
  const session = "result" in created ? obj(created.result)?.["session"] : null
  const row = () => conn.query<{ native_id: string | null }, [string]>("SELECT native_id FROM sessions WHERE id = ?").get(String(session))
  expect(row()?.native_id).toBeNull()
  fake.launches.at(-1)?.update({ type: "native", nativeId: asNativeId("thread-1") })
  expect(row()?.native_id).toBe("thread-1")
})

test("create starts in master mode unless the client turns it off", () => {
  const { hub } = setup()
  const create = (masterMode?: boolean) => {
    const created = hub.command({ method: "create", provider: "codex", cwd: sample("x", "codex", "idle").cwd, prompt: "", model: null, effort: null, permissionMode: "default", accountId: DEFAULT_ACCOUNT, configDir: null, ...(masterMode === undefined ? {} : { masterMode }) })
    const id = "result" in created ? str(obj(created.result)?.["session"]) : null
    return hub.subscribe(() => true).sessions.find((s) => s.id === id)
  }
  expect([create(), create(false)].map((s) => [s?.role, s?.masterMode])).toEqual([
    ["master", true],
    ["master", false],
  ])
})

test("shutdown refuses new work at once, is idempotent, and survives a failing close", async () => {
  const db = tempDb()
  dbs.push(db)
  const conn = db.open()
  createSession(conn, { ...sample("a", "claude", "idle"), nativeId: asNativeId("na") })
  createSession(conn, { ...sample("b", "claude", "idle"), nativeId: asNativeId("nb") })
  let closes = 0
  let release = () => {}
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  const hub = makeHub(conn, (session) => ({
    input: async () => {},
    interrupt: () => {},
    answer: () => false,
    close: async () => {
      closes += 1
      await gate
      if (session.id === asSessionId("a")) {
        throw new Error("close failed")
      }
    },
  }))
  hub.command({ method: "send", session: asSessionId("a"), text: "go", images: [], files: [] })
  hub.command({ method: "send", session: asSessionId("b"), text: "go", images: [], files: [] })
  const first = hub.shutdown()
  expect(hub.shutdown()).toBe(first)
  expect(hub.command({ method: "send", session: asSessionId("a"), text: "late", images: [], files: [] })).toEqual({ error: "coordinator is stopping" })
  release()
  await first
  expect(closes).toBe(2)
})

test("updates from a run that is no longer live keep their run and change no state", () => {
  const { conn, hub, fake, provider: first } = running()
  first.update({ type: "exited" })
  hub.command({ method: "send", session: id, text: "second run", images: [], files: [] })
  expect(fake.launches.length).toBe(2)
  first.update({ type: "event", event: { kind: "text", block: "late", text: "from run 1" } })
  approval(first.update, "late")
  first.update({ type: "event", event: { kind: "turn-end", isError: false, stopReason: null, costUsd: 0, contextTokens: 0, numTurns: null, durationMs: null, text: "" } })
  const scope = conn.query<{ scope: number }, []>("SELECT scope FROM history WHERE body LIKE '%from run 1%'").get()
  expect(scope?.scope).toBe(1)
  const snapshot = hub.subscribe(() => true)
  expect(snapshot.approvals).toEqual([])
  expect(snapshot.sessions[0]?.state).toBe("running")
  expect(snapshot.sessions[0]?.run).toBe(2)
})

test("a snapshot over its budget leaves out the oldest histories, not the newest", () => {
  const db = tempDb()
  dbs.push(db)
  const conn = db.open()
  createSession(conn, { ...sample("old", "claude", "idle"), createdAt: 1 })
  createSession(conn, { ...sample("new", "claude", "idle"), createdAt: 2 })
  const hub = makeHub(conn, fakeLaunch().launch)
  const text = "x".repeat(1000)
  ;["old", "new"].forEach((s) => record(conn, asSessionId(s), 1, { kind: "text", block: "b", text }))
  const snapshot = hub.subscribe(() => true, 1500)
  expect(snapshot.history["new"]).toEqual({ evicted: false, events: [{ kind: "text", block: "b", text }] })
  expect(snapshot.history["old"]).toEqual({ error: "history not included: the snapshot is over its size limit" })
})

const interruptions = (conn: ReturnType<ReturnType<typeof tempDb>["open"]>) => {
  const h = loadHistory(conn, id)
  return "events" in h ? h.events.flatMap((e) => (e.kind === "interrupted" ? [e.reason] : [])) : []
}

test("a provider lost mid-turn records an interruption; an idle one does not", () => {
  const { conn, provider } = running()
  provider.update({ type: "exited" })
  expect(interruptions(conn)).toEqual(["the provider stopped"])
  const idle = running()
  idle.provider.update({ type: "event", event: { kind: "turn-end", isError: false, stopReason: null, costUsd: 0, contextTokens: 0, numTurns: null, durationMs: null, text: "" } })
  idle.provider.update({ type: "exited" })
  expect(interruptions(idle.conn)).toEqual([])
})

test("a restart records each lost turn once", () => {
  const db = tempDb()
  dbs.push(db)
  createSession(db.open(), { ...sample("s", "claude", "running"), nativeId: asNativeId("n") })
  makeHub(db.open(), fakeLaunch().launch)
  makeHub(db.open(), fakeLaunch().launch)
  expect(interruptions(db.open())).toEqual(["the coordinator restarted"])
})

test("shutdown records the turns it stops", async () => {
  const { conn, hub } = running()
  await hub.shutdown()
  expect(interruptions(conn)).toEqual(["the coordinator stopped"])
})

// Master "s" running with one spawned worker
const withWorker = async () => {
  const ctx = running()
  const r = await ctx.hub.tool(id, "spawn_subagent", { name: "w", task: "go" }, new AbortController().signal)
  const worker = asSessionId(String("result" in r ? obj(r.result)?.["id"] : ""))
  return { ...ctx, worker }
}

test("close stops a master and its workers; reopen brings them back without starting agents", async () => {
  const { hub, fake, worker } = await withWorker()
  expect(hub.command({ method: "close", session: id })).toEqual({ result: {} })
  expect(fake.launches.every((l) => l.closed)).toBe(true)
  const closed = hub.subscribe(() => true).sessions
  expect(closed.map((s) => [s.id, s.closed, s.live])).toEqual([
    [id, true, false],
    [worker, true, false],
  ])
  const launches = fake.launches.length
  hub.command({ method: "reopen", session: id })
  expect(hub.subscribe(() => true).sessions.map((s) => s.closed)).toEqual([false, false])
  expect(fake.launches.length).toBe(launches)
})

test("archiving a worker stops it and keeps it closed through its master's reopen; unarchiving brings it back", async () => {
  const { hub, fake, worker } = await withWorker()
  const workerLaunch = fake.launches[1]
  expect(hub.command({ method: "archive", session: worker })).toEqual({ result: {} })
  expect(workerLaunch?.closed).toBe(true)
  const states = () => hub.subscribe(() => true).sessions.map((s) => [s.id, s.closed, s.archived])
  expect(states()).toEqual([
    [id, false, false],
    [worker, true, true],
  ])
  hub.command({ method: "close", session: id })
  hub.command({ method: "reopen", session: id })
  expect(states()).toEqual([
    [id, false, false],
    [worker, true, true],
  ])
  expect(hub.command({ method: "archive", session: id })).toEqual({ error: "only workers are archived" })
  hub.command({ method: "unarchive", session: worker })
  expect(states()).toEqual([
    [id, false, false],
    [worker, false, false],
  ])
})

test("removing a master deletes it, its workers and their history; removing a worker keeps the master", async () => {
  const { conn, hub, worker } = await withWorker()
  const second = await hub.tool(id, "spawn_subagent", { name: "w2", task: "go" }, new AbortController().signal)
  const w2 = asSessionId(String("result" in second ? obj(second.result)?.["id"] : ""))
  const events: Array<ServerMessage> = []
  hub.subscribe((m) => events.push(m) > 0)
  hub.command({ method: "remove", session: w2 })
  expect(hub.subscribe(() => true).sessions.map((s) => s.id)).toEqual([id, worker])
  hub.command({ method: "remove", session: id })
  expect(hub.subscribe(() => true).sessions).toEqual([])
  const removed = events.flatMap((m) => (m.type === "event" && m.event.kind === "removed" ? [m.event.session] : []))
  expect(removed).toEqual([w2, worker, id])
  expect(conn.query<{ n: number }, []>("SELECT COUNT(*) AS n FROM history").get()?.n).toBe(0)
  expect(conn.query<{ n: number }, []>("SELECT COUNT(*) AS n FROM sessions").get()?.n).toBe(0)
})

test("a wait on a worker that is removed answers instead of failing", async () => {
  const { hub, worker } = await withWorker()
  const waiting = hub.tool(id, "wait_for_subagents", {}, new AbortController().signal)
  hub.command({ method: "remove", session: worker })
  const r = await waiting
  expect("result" in r ? obj(r.result)?.["workers"] : null).toEqual([{ id: worker, removed: true }])
})

test("a saved permission event carries the request's choices for replay", () => {
  const { conn, provider } = running()
  approval(provider.update, "r")
  const h = loadHistory(conn, id)
  const saved = "events" in h ? h.events.find((e) => e.kind === "permission") : undefined
  expect(saved?.kind === "permission" ? saved.choices : null).toEqual(["accept", "decline"])
})

test("a removed session ignores everything its stopping provider still sends", () => {
  const { conn, hub, provider } = running()
  hub.command({ method: "remove", session: id })
  expect(() => {
    provider.update({ type: "event", event: { kind: "text", block: "late", text: "after removal" } })
    provider.update({ type: "error", message: "late error" })
    provider.update({ type: "native", nativeId: asNativeId("late-thread") })
    approval(provider.update, "late")
    provider.update({ type: "exited" })
  }).not.toThrow()
  expect(conn.query<{ n: number }, []>("SELECT COUNT(*) AS n FROM history").get()?.n).toBe(0)
  expect(hub.subscribe(() => true).sessions).toEqual([])
})

test("a reopened session cannot start a new provider until the old one has stopped", async () => {
  const db = tempDb()
  dbs.push(db)
  const conn = db.open()
  createSession(conn, { ...sample("s", "claude", "idle"), nativeId: asNativeId("n") })
  let release = () => {}
  const stopped = new Promise<void>((resolve) => {
    release = resolve
  })
  let launches = 0
  const hub = makeHub(conn, () => {
    launches += 1
    return { input: async () => {}, interrupt: () => {}, answer: () => false, close: () => stopped }
  })
  hub.command({ method: "send", session: id, text: "first", images: [], files: [] })
  hub.command({ method: "close", session: id })
  hub.command({ method: "reopen", session: id })
  expect(hub.command({ method: "send", session: id, text: "too soon", images: [], files: [] })).toEqual({ error: "the session's previous provider has not stopped yet; try again shortly, or restart the coordinator to recover" })
  release()
  await stopped
  await Bun.sleep(0)
  expect(hub.command({ method: "send", session: id, text: "now", images: [], files: [] })).toMatchObject({ result: { accepted: "coordinator" } })
  expect(launches).toBe(2)
})

// A provider whose close the test settles
const closable = () => {
  const db = tempDb()
  dbs.push(db)
  const conn = db.open()
  createSession(conn, { ...sample("s", "claude", "idle"), nativeId: asNativeId("n") })
  let settle: (failed: boolean) => void = () => {}
  const closed = new Promise<void>((resolve, reject) => {
    settle = (failed) => (failed ? reject(new Error("did not exit")) : resolve())
  })
  const hub = makeHub(conn, () => ({ input: async () => {}, interrupt: () => {}, answer: () => false, close: () => closed }))
  return { hub, settle, closed }
}

test("a close that fails keeps the session from starting another provider", async () => {
  const { hub, settle, closed } = closable()
  hub.command({ method: "send", session: id, text: "first", images: [], files: [] })
  hub.command({ method: "close", session: id })
  hub.command({ method: "reopen", session: id })
  settle(true)
  await closed.catch(() => {})
  await Bun.sleep(0)
  expect(hub.command({ method: "send", session: id, text: "again", images: [], files: [] })).toEqual({
    error: "the session's previous provider has not stopped yet; try again shortly, or restart the coordinator to recover",
  })
})

test("shutdown also waits for a close that started earlier", async () => {
  const { hub, settle } = closable()
  hub.command({ method: "send", session: id, text: "first", images: [], files: [] })
  hub.command({ method: "close", session: id })
  let done = false
  const stopping = hub.shutdown().then(() => {
    done = true
  })
  await Bun.sleep(10)
  expect(done).toBe(false)
  settle(false)
  await stopping
  expect(done).toBe(true)
})

// Session on one account's config dir, with another account to move to
const accountsSetup = (state: SessionState) => {
  const root = fs.mkdtempSync(path.join(tmpdir(), "daycare-accounts-"))
  dirs.push(root)
  const from = asDirPath(path.join(root, "from"))
  const to = asDirPath(path.join(root, "to"))
  const db = tempDb()
  dbs.push(db)
  const conn = db.open()
  createSession(conn, { ...sample("s", "claude", state), nativeId: asNativeId("n"), configDir: from })
  const fake = fakeLaunch()
  return { conn, hub: makeHub(conn, fake.launch), fake, from, to, work: asAccountId("work") }
}

const stored = (hub: ReturnType<typeof makeHub>) => hub.subscribe(() => true).sessions[0]

test("moving a running session stops it and carries its transcript to the new account", async () => {
  const { hub, fake, from, to, work } = accountsSetup("idle")
  const transcript = path.join(from, "projects", "-tmp", "n.jsonl")
  fs.mkdirSync(path.dirname(transcript), { recursive: true })
  fs.writeFileSync(transcript, "{}\n")
  hub.command({ method: "send", session: id, text: "go", images: [], files: [] })
  expect(await hub.move(id, work, to)).toEqual({ result: {} })
  expect(fake.launches[0]?.closed).toBe(true)
  expect(fs.readFileSync(path.join(to, "projects", "-tmp", "n.jsonl"), "utf8")).toBe("{}\n")
  expect(stored(hub)).toMatchObject({ accountId: work, configDir: to, nativeId: "n", state: "interrupted", live: false })
})

test("a session whose transcript stays behind starts a new conversation on the new account", async () => {
  const { conn, hub, to, work } = accountsSetup("idle")
  await hub.move(id, work, to)
  const moved = stored(hub)
  expect(moved).toMatchObject({ accountId: work, configDir: to, state: "creating" })
  expect(moved?.nativeId).not.toBe("n")
  const h = loadHistory(conn, id)
  expect("events" in h ? h.events.map((e) => e.kind) : []).toEqual(["notice"])
})

test("a session not yet started moves without a transcript", async () => {
  const { conn, hub, to, work } = accountsSetup("creating")
  await hub.move(id, work, to)
  expect(stored(hub)).toMatchObject({ accountId: work, configDir: to, nativeId: "n", state: "creating" })
  expect(loadHistory(conn, id)).toEqual({ evicted: false, events: [] })
})

test("codex sessions have no account to move", async () => {
  const db = tempDb()
  dbs.push(db)
  const conn = db.open()
  createSession(conn, sample("c", "codex", "idle"))
  const hub = makeHub(conn, fakeLaunch().launch)
  expect(await hub.move(asSessionId("c"), asAccountId("work"), null)).toEqual({ error: "only claude sessions have accounts" })
})

test("a model switch reaches a running claude and sticks for later launches", async () => {
  const { hub, provider } = running()
  expect(await hub.setModel(id, "haiku")).toEqual({ result: {} })
  expect(provider.models).toEqual(["haiku"])
  expect(stored(hub)?.model).toBe("haiku")
  const idle = setup()
  await idle.hub.setModel(id, "sonnet")
  expect(idle.fake.launches).toEqual([])
  expect(stored(idle.hub)?.model).toBe("sonnet")
})

test("an effort switch reaches a running claude and sticks for later launches", async () => {
  const { hub, provider } = running()
  expect(await hub.setEffort(id, "max")).toEqual({ result: {} })
  expect(provider.efforts).toEqual(["max"])
  expect(stored(hub)?.effort).toBe("max")
  const idle = setup()
  await idle.hub.setEffort(id, "low")
  expect(idle.fake.launches).toEqual([])
  expect(stored(idle.hub)?.effort).toBe("low")
  expect(await idle.hub.setEffort(id, "extreme")).toEqual({ error: "unknown effort level extreme" })
})

test("codex sessions do not switch effort levels", async () => {
  const db = tempDb()
  dbs.push(db)
  const conn = db.open()
  createSession(conn, sample("c", "codex", "idle"))
  expect(await makeHub(conn, fakeLaunch().launch).setEffort(asSessionId("c"), "low")).toEqual({ error: "only claude sessions switch effort levels" })
})

test("codex sessions do not switch models", async () => {
  const db = tempDb()
  dbs.push(db)
  const conn = db.open()
  createSession(conn, sample("c", "codex", "idle"))
  expect(await makeHub(conn, fakeLaunch().launch).setModel(asSessionId("c"), "haiku")).toEqual({ error: "only claude sessions switch models" })
})

test("send records images and files on the user event and hands both to the provider", () => {
  const db = tempDb()
  dbs.push(db)
  const conn = db.open()
  createSession(conn, { ...sample("s", "claude", "idle"), nativeId: asNativeId("n") })
  const inputs: Array<{ text: string; images: number }> = []
  const hub = makeHub(conn, () => ({
    input: async (text, images = []) => {
      inputs.push({ text, images: images.length })
    },
    interrupt: () => {},
    answer: () => false,
    close: async () => {},
  }))
  const image = { mediaType: "image/png" as const, data: asBase64("iVBORw0KGgo=") }
  const file = asFilePath("/tmp/data.csv")
  expect(hub.send(id, { text: "look", images: [image], files: [file] })).toEqual({ accepted: "coordinator", entry: 1 })
  expect(inputs).toEqual([{ text: "Attached file: /tmp/data.csv\n\nlook", images: 1 }])
  const rows = hub.page(id, null, 10)?.rows ?? []
  expect(rows).toEqual([{ entry: 1, event: { kind: "user", text: "look", images: [image], omittedImages: 0, files: [file] } }])
})

test("observers see every numbered event and state matches the snapshot point", () => {
  const { hub, fake } = setup()
  const seen: Array<[number, string]> = []
  const stop = hub.observe((seq, event) => seen.push([seq, event.kind]))
  const before = hub.state()
  expect(before.epoch).toBe(hub.epoch)
  hub.send(id, { text: "go", images: [], files: [] })
  fake.launches[0]?.update({ type: "event", event: { kind: "text", block: "b", text: "hi" } })
  stop()
  fake.launches[0]?.update({ type: "event", event: { kind: "text", block: "c", text: "later" } })
  expect(seen[0]?.[0]).toBe(before.seq + 1)
  expect(seen.map(([, kind]) => kind)).toContain("chat")
  expect(seen.every(([seq], i) => i === 0 || seq === (seen[i - 1]?.[0] ?? 0) + 1)).toBe(true)
  expect(hub.subscribe(() => true).epoch).toBe(hub.epoch)
  expect(hub.summary(id)?.preview).toBe("later")
})

test("keep awake follows busy sessions, persists its mode and carries the desktop's lid state", () => {
  const db = tempDb()
  dbs.push(db)
  const conn = db.open()
  createSession(conn, { ...sample("s", "claude", "idle"), nativeId: asNativeId("n") })
  let held = false
  const assertion = { hold: () => void (held = true), release: () => void (held = false), held: () => held }
  const powers: Array<{ holding: boolean; busyCount: number }> = []
  const fake = fakeLaunch()
  const hub = makeHub(conn, fake.launch, { assertion })
  hub.observe((_seq, event) => {
    if (event.kind === "power") {
      powers.push({ holding: event.power.holding, busyCount: event.power.busyCount })
    }
  })
  hub.send(id, { text: "go", images: [], files: [] })
  expect(hub.state().power).toMatchObject({ mode: "while-running", holding: true, busyCount: 1 })
  fake.launches[0]?.update({ type: "event", event: { kind: "turn-end", isError: false, stopReason: null, costUsd: 0, contextTokens: 0, numTurns: 1, durationMs: 1, text: "" } })
  expect(hub.state().power).toMatchObject({ holding: false, busyCount: 0 })
  expect(powers).toEqual([
    { holding: true, busyCount: 1 },
    { holding: false, busyCount: 0 },
  ])
  hub.command({ method: "power", mode: "always" })
  hub.command({ method: "lid", lid: { enabled: true, active: false } })
  expect(hub.state().power).toMatchObject({ mode: "always", holding: true, lidClosed: { enabled: true, active: false } })
  expect(makeHub(conn, fake.launch).state().power.mode).toBe("always")
})

test("media a tool writes under the session's cwd becomes a media event and is servable", () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(tmpdir(), "daycare-hub-media-")))
  dirs.push(dir)
  const db = tempDb()
  dbs.push(db)
  const conn = db.open()
  createSession(conn, { ...sample("s", "claude", "idle"), nativeId: asNativeId("n"), cwd: asDirPath(dir) })
  const fake = fakeLaunch()
  const hub = makeHub(conn, fake.launch)
  const media: Array<string> = []
  hub.observe((_seq, event) => {
    if (event.kind === "media") {
      media.push(...event.items.map((m) => m.name))
    }
  })
  hub.send(id, { text: "draw", images: [], files: [] })
  const update = fake.launches[0]!.update
  update({ type: "event", event: { kind: "tool-start", toolUseId: asToolUseId("w"), name: "Write", title: "", input: { file_path: path.join(dir, "chart.png") }, parentToolUseId: null } })
  fs.writeFileSync(path.join(dir, "chart.png"), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]))
  update({ type: "event", event: { kind: "tool-end", toolUseId: asToolUseId("w"), isError: false, content: "ok", structured: null, images: [] } })
  expect(media).toEqual(["chart.png"])
  expect(hub.media(id).map((m) => [m.name, m.mimeType])).toEqual([["chart.png", "image/png"]])
  expect(hub.resolveMedia(id, path.join(dir, "chart.png"))?.entry).toBe(3)
  expect(hub.resolveMedia(id, "/etc/hosts")).toBeNull()
})

test("background agents keep a session working past its turn end", () => {
  const { hub, provider } = running()
  const state = () => hub.state().sessions.find((s) => s.id === id)?.state
  const turnEnd: ChatEvent = { kind: "turn-end", isError: false, stopReason: null, costUsd: 0, contextTokens: 0, numTurns: null, durationMs: null, text: "" }
  const task = (status: string): ChatEvent => ({ kind: "task", taskId: asTaskId("t"), status, description: "", subagentType: null, summary: "", lastTool: null, usage: null })
  provider.update({ type: "event", event: task("running") })
  provider.update({ type: "event", event: turnEnd })
  expect(state()).toBe("running")
  provider.update({ type: "event", event: task("completed") })
  expect(state()).toBe("idle")
  provider.update({ type: "event", event: { kind: "text-delta", block: "b", text: "more" } })
  expect(state()).toBe("running")
  provider.update({ type: "event", event: turnEnd })
  expect(state()).toBe("idle")
})
