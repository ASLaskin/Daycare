// Single owner of sessions, approvals, persistence and event order.

import type { Database } from "bun:sqlite"
import { randomUUID } from "node:crypto"
import type { DesktopCatalog } from "../shared/catalog.ts"
import type { ChatEvent } from "../shared/chat.ts"
import type {
  Accepted,
  Approval,
  Command,
  Entry,
  Epoch,
  HubEvent,
  LiveSession,
  MediaItem,
  ServerMessage,
  SessionHistory,
  Snapshot,
  StoredSession,
} from "../shared/coordinator.ts"
import { asEpoch, asNativeId } from "../shared/coordinator.ts"
import { fileRefText } from "../shared/files.ts"
import { keepKnown, type SessionGroup, ungroupSession } from "../shared/groups.ts"
import { type AccountId, asSessionId, type DirPath, type FilePath, type RequestId, type SessionId } from "../shared/ids.ts"
import type { ChatImage } from "../shared/images.ts"
import { isEffortLevel } from "../shared/efforts.ts"
import type { Json } from "../shared/json.ts"
import type { HistoryPage } from "../shared/mobile.ts"
import type { Battery, PowerState } from "../shared/power.ts"
import type { Usage } from "../shared/usage.ts"
import { makeActivity } from "./activity.ts"
import { type Cursor, loadHistory, loadRows, page, record, type Summary, summary } from "./history.ts"
import { makeMediaIndex } from "./media.ts"
import { isNoteToolName } from "../main/control/noteTools.ts"
import { makeNotes } from "./notes.ts"
import { ACK_MS, makeOrchestration, type WorkerSpec } from "./orchestration.ts"
import { type Assertion, noAssertion } from "./power/assertion.ts"
import { makePower } from "./power/power.ts"
import type { LaunchOptions, ProviderHandle, ProviderUpdate } from "./provider.ts"
import { makeSpawnApprovals } from "./spawnApproval.ts"
import * as store from "./store.ts"
import { carryTranscript } from "./transcript.ts"

export type Launch = (session: StoredSession, update: (u: ProviderUpdate) => void, options: LaunchOptions) => ProviderHandle

// False when the subscriber can take no more
export type Subscriber = (msg: ServerMessage) => boolean

// Every numbered event, in broadcast order
export type Observer = (seq: number, event: HubEvent) => void

export interface HubOptions {
  readonly ackMs?: number
  // Idle sleep assertion; tests hold none
  readonly assertion?: Assertion
  // Why keep awake cannot work on this platform
  readonly powerUnsupported?: string
  // Drops files kept for a removed session
  readonly onRemoved?: (id: SessionId) => void
}

// What one user turn carries
export interface UserMessage {
  readonly text: string
  readonly images: ReadonlyArray<ChatImage>
  readonly files: ReadonlyArray<FilePath>
}

// Slim state without history
export interface HubState {
  readonly epoch: Epoch
  readonly seq: number
  readonly sessions: ReadonlyArray<LiveSession>
  readonly approvals: ReadonlyArray<Approval>
  readonly power: PowerState
  readonly unavailable: ReadonlyArray<string>
  readonly catalog: DesktopCatalog | null
  readonly usage: Usage | null
  readonly groups: ReadonlyArray<SessionGroup>
}

// History budget for one snapshot
export const SNAPSHOT_BUDGET = 192 * 1024 * 1024

export type CommandResult = { readonly result: Json } | { readonly error: string }

const REFUSALS = ["deny", "decline", "cancel"]

const approvalKey = (session: SessionId, request: string) => `${session} ${request}`

// Text the provider gets: file references ahead of the message
export const providerText = (message: UserMessage) => [...message.files.map(fileRefText), message.text].filter(Boolean).join("\n\n")

export const makeHub = (db: Database, launch: Launch, options: HubOptions = {}) => {
  const epoch = asEpoch(randomUUID())
  const recovered = store.recover(db)
  const loaded = store.loadSessions(db)
  const sessions = new Map(loaded.flatMap((l) => ("session" in l ? [[l.session.id, l.session] as const] : [])))
  const unavailable = loaded.flatMap((l) => ("error" in l ? [l.error] : []))
  const providers = new Map<SessionId, { readonly handle: ProviderHandle; readonly run: number }>()
  const approvals = new Map<string, Approval>()
  // Run being launched, before its handle exists
  const launching = new Map<SessionId, number>()
  // Providers still shutting down after close
  const closing = new Map<SessionId, Promise<void>>()
  const subscribers = new Set<Subscriber>()
  const observers = new Set<Observer>()
  let seq = 0
  // Set when shutdown begins
  let stopping: Promise<void> | null = null
  // Re-checks orchestration waits
  let settleWaits = () => {}
  // Ends a master's pending waits
  let interruptWaits = (_master: SessionId) => {}
  let workerModels = store.loadWorkerModels(db)
  let workerEfforts = store.loadWorkerEfforts(db)
  let agentOptions = store.loadAgentOptions(db)
  let catalog = store.loadCatalog(db)
  // Null until a desktop pushes one
  let usage: Usage | null = null
  let groups = store.loadGroups(db)

  const session = (id: SessionId) => {
    const s = sessions.get(id)
    if (!s) {
      throw new Error(`no such session ${id}`)
    }
    return s
  }

  const live = (s: StoredSession): LiveSession => ({ ...s, live: providers.has(s.id) })

  const broadcast = (event: HubEvent) => {
    seq += 1
    const msg: ServerMessage = { type: "event", seq, event }
    observers.forEach((observe) => observe(seq, event))
    subscribers.forEach((send) => {
      if (!send(msg)) {
        subscribers.delete(send)
      }
    })
    settleWaits()
  }

  const power = makePower({
    assertion: options.assertion ?? noAssertion,
    load: () => store.loadKeepAwake(db),
    save: (mode) => store.saveKeepAwake(db, mode),
    onChange: (state) => broadcast({ kind: "power", power: state }),
    ...(options.powerUnsupported ? { unsupported: options.powerUnsupported } : {}),
  })

  // Sessions whose provider is working on a turn
  const busyCount = () => [...sessions.values()].filter((s) => providers.has(s.id) && (s.state === "running" || s.state === "creating")).length

  const activity = makeActivity()
  const notes = makeNotes(db, { session, changed: (mission, project) => broadcast({ kind: "notes", mission, project }) })
  const media = makeMediaIndex({ cwd: (id) => sessions.get(id)?.cwd ?? null, rows: (id) => loadRows(db, id) })

  const refresh = (id: SessionId) => {
    const loaded = store.getSession(db, id)
    if (!loaded || "error" in loaded) {
      throw new Error(loaded ? loaded.error : `session ${id} vanished`)
    }
    sessions.set(id, loaded.session)
    broadcast({ kind: "session", session: live(loaded.session) })
    power.setBusy(busyCount())
  }

  // Saves and broadcasts groups, dropping unknown sessions
  const setGroups = (next: ReadonlyArray<SessionGroup>) => {
    const kept = keepKnown(next, (id) => sessions.has(id))
    if (JSON.stringify(kept) === JSON.stringify(groups)) {
      return
    }
    groups = kept
    store.saveGroups(db, groups)
    broadcast({ kind: "groups", groups })
  }

  // Recorded under its run, by default the latest
  const chat = (id: SessionId, event: ChatEvent, run = session(id).run): Entry => {
    const entry = record(db, id, run, event)
    broadcast({ kind: "chat", session: id, entry, event })
    const found = media.notice(id, entry, event)
    if (found.length) {
      broadcast({ kind: "media", session: id, items: found })
    }
    return entry
  }

  // Ends an orphaned turn and marks the session interrupted
  const lose = (id: SessionId, reason: string) => {
    const { state } = session(id)
    if (state === "running" || state === "creating") {
      chat(id, { kind: "interrupted", reason })
    }
    store.interrupt(db, id)
  }

  // Withdrawn without an answer
  const withdraw = (id: SessionId, request: RequestId) => {
    if (approvals.delete(approvalKey(id, request))) {
      chat(id, { kind: "permission-resolved", requestId: request, allowed: false, reason: "cancelled" })
    }
  }

  const spawnApprovals = makeSpawnApprovals({
    raise: (approval) => {
      approvals.set(approvalKey(approval.session, approval.request), approval)
      broadcast({ kind: "approval", approval })
      chat(approval.session, approval.event)
    },
    withdraw,
  })

  const cancelApprovals = (id: SessionId) =>
    [...approvals.values()]
      .filter((a) => a.session === id)
      .forEach((a) => {
        withdraw(id, a.request)
        spawnApprovals.cancel(id, a.request)
      })

  // Output from a dead run: stored, never changes state
  const stale = (id: SessionId, run: number, u: ProviderUpdate) => {
    switch (u.type) {
      case "event":
        chat(id, u.event, run)
        return
      case "error":
        chat(id, { kind: "error", message: u.message }, run)
        return
      case "native":
        store.patch(db, id, { nativeId: u.nativeId })
        refresh(id)
        return
      case "created":
      case "approval":
      case "approval-gone":
      case "exited":
        return
    }
  }

  const update = (id: SessionId, run: number, u: ProviderUpdate) => {
    if (!sessions.has(id)) {
      return
    }
    if ((providers.get(id)?.run ?? launching.get(id)) !== run) {
      stale(id, run, u)
      return
    }
    switch (u.type) {
      case "event": {
        chat(id, u.event)
        if (u.event.kind === "turn-end" && u.event.isError) {
          store.patch(db, id, { error: u.event.text || u.event.stopReason || "turn failed" })
        }
        // Background agents keep a session working past its turn end
        const next = activity.observe(id, u.event)
        if (next === "done") {
          store.finishTurn(db, id)
          refresh(id)
        }
        if (next === "busy" && session(id).state === "idle") {
          store.patch(db, id, { state: "running" })
          refresh(id)
        }
        return
      }
      case "native":
        store.patch(db, id, { nativeId: u.nativeId })
        refresh(id)
        return
      case "created":
        if (session(id).state === "creating") {
          store.patch(db, id, { state: "running" })
          refresh(id)
        }
        return
      case "approval": {
        // Choices are saved with the event for replay
        const event = u.event.kind === "permission" ? { ...u.event, choices: u.choices } : u.event
        const approval: Approval = { session: id, request: u.request, choices: u.choices, event }
        approvals.set(approvalKey(id, u.request), approval)
        broadcast({ kind: "approval", approval })
        chat(id, event)
        return
      }
      case "approval-gone":
        withdraw(id, u.request)
        return
      case "error":
        store.patch(db, id, { error: u.message })
        chat(id, { kind: "error", message: u.message })
        refresh(id)
        return
      case "exited":
        providers.delete(id)
        activity.forget(id)
        lose(id, "the provider stopped")
        cancelApprovals(id)
        refresh(id)
        return
    }
  }

  // Running provider, launched on demand
  const provider = (id: SessionId): ProviderHandle => {
    if (stopping) {
      throw new Error("coordinator is stopping")
    }
    if (closing.has(id)) {
      throw new Error("the session's previous provider has not stopped yet; try again shortly, or restart the coordinator to recover")
    }
    const running = providers.get(id)
    if (running) {
      return running.handle
    }
    const run = store.startRun(db, id)
    refresh(id)
    launching.set(id, run)
    try {
      const options: LaunchOptions = { codeMode: agentOptions.codeMode, unreadNotes: () => notes.unread(id) }
      const handle = launch(session(id), (u) => update(id, run, u), options)
      providers.set(id, { handle, run })
      return handle
    } catch (e) {
      store.patch(db, id, { error: e instanceof Error ? e.message : String(e) })
      store.interrupt(db, id)
      refresh(id)
      throw e
    } finally {
      launching.delete(id)
    }
  }

  // Delivered settles on provider acceptance
  const deliver = (id: SessionId, message: UserMessage): { readonly entry: Entry; readonly delivered: Promise<void> } => {
    if (session(id).closed) {
      throw new Error("session is closed")
    }
    const handle = provider(id)
    store.startTurn(db, id)
    const entry = chat(id, { kind: "user", text: message.text, images: [...message.images], omittedImages: 0, files: [...message.files] })
    const delivered = handle.input(providerText(message), message.images)
    refresh(id)
    return { entry, delivered }
  }

  const textOnly = (text: string): UserMessage => ({ text, images: [], files: [] })

  // Answers on coordinator acceptance; a user message ends the session's waits
  const sendAccepted = (id: SessionId, message: UserMessage): Accepted => {
    const { entry, delivered } = deliver(id, message)
    delivered.catch(() => {})
    interruptWaits(id)
    return { accepted: "coordinator", entry }
  }

  // Records a session before any provider process starts
  const createSession = (
    s: Pick<StoredSession, "provider" | "role" | "masterMode" | "parentId" | "name" | "icon" | "cwd" | "model" | "effort" | "permissionMode" | "accountId" | "configDir">,
  ) => {
    const id = asSessionId(store.newId())
    store.createSession(db, {
      ...s,
      id,
      nativeId: s.provider === "claude" ? asNativeId(store.newId()) : null,
      state: "creating",
      closed: false,
      archived: false,
      error: null,
      createdAt: Date.now(),
      run: 0,
    })
    refresh(id)
    return id
  }

  const needsUser = (id: SessionId) => [...approvals.values()].some((a) => a.session === id)

  const orchestration = makeOrchestration(
    {
      session,
      sessions: () => [...sessions.values()],
      needsUser,
      workerModels: () => workerModels,
      workerEfforts: () => workerEfforts,
      agentOptions: () => agentOptions,
      approveSpawn: spawnApprovals.ask,
      createWorker: (w: WorkerSpec) =>
        createSession({
          provider: w.provider,
          role: "worker",
          masterMode: false,
          parentId: w.master.id,
          name: w.name,
          icon: null,
          cwd: w.cwd,
          model: w.model,
          effort: w.effort,
          permissionMode: w.master.permissionMode,
          accountId: w.master.accountId,
          configDir: w.master.configDir,
        }),
      send: (id, text) => deliver(id, textOnly(text)).delivered,
      archive: (id) => archive(id),
      history: (id) => loadHistory(db, id),
    },
    options.ackMs ?? ACK_MS,
  )
  settleWaits = orchestration.settle
  interruptWaits = orchestration.interrupt

  // Turns lost to an unclean stop
  recovered.filter((id) => sessions.has(id)).forEach((id) => chat(id, { kind: "interrupted", reason: "the coordinator restarted" }))

  // A master with its workers, or a single worker
  const family = (id: SessionId) =>
    session(id).role === "master" ? [id, ...[...sessions.values()].filter((w) => w.parentId === id).map((w) => w.id)] : [id]

  // Stops a session's agent and withdraws its approvals
  const stopOne = (id: SessionId, reason: string) => {
    activity.forget(id)
    const running = providers.get(id)
    if (running) {
      const closed: Promise<void> = running.handle.close().then(() => {
        if (closing.get(id) === closed) {
          closing.delete(id)
        }
      })
      closed.catch((e: Error) => console.error(`stopping ${id}: ${e.message}`))
      closing.set(id, closed)
    }
    providers.delete(id)
    if (running) {
      lose(id, reason)
    }
    store.interrupt(db, id)
    cancelApprovals(id)
  }

  // Stops a worker and sets it aside, keeping its history
  const archive = (id: SessionId) => {
    if (session(id).role !== "worker") {
      throw new Error("only workers are archived")
    }
    stopOne(id, "the worker was archived")
    store.patch(db, id, { closed: true, archived: true })
    refresh(id)
  }

  // Repoints a stopped session, starting fresh when its transcript stays behind
  const repoint = (id: SessionId, accountId: AccountId, configDir: DirPath | null) => {
    const s = session(id)
    const carried = s.nativeId !== null && carryTranscript(s.nativeId, s.configDir, configDir)
    if (carried || s.state === "creating") {
      store.patch(db, id, { accountId, configDir })
      refresh(id)
      return
    }
    store.patch(db, id, { accountId, configDir, nativeId: asNativeId(store.newId()), state: "creating" })
    chat(id, { kind: "notice", message: "Started a new conversation: the previous one could not be moved to this account." })
    refresh(id)
  }

  // Stops the session, then moves it once its provider is gone
  const move = async (id: SessionId, accountId: AccountId, configDir: DirPath | null) => {
    const s = session(id)
    if (s.provider !== "claude") {
      throw new Error("only claude sessions have accounts")
    }
    if (s.accountId === accountId) {
      return
    }
    stopOne(id, "the session moved to another account")
    refresh(id)
    const stopped = closing.get(id)
    // Blocks relaunch until moved
    const moved = (stopped ?? Promise.resolve()).catch(() => {}).then(() => repoint(id, accountId, configDir))
    closing.set(id, moved)
    try {
      await moved
    } finally {
      if (closing.get(id) === moved) {
        closing.delete(id)
      }
    }
  }

  // Live on a running provider, and for every later launch
  const setModel = async (id: SessionId, model: string) => {
    const s = session(id)
    if (s.provider !== "claude") {
      throw new Error("only claude sessions switch models")
    }
    if (!model || s.model === model) {
      return
    }
    await providers.get(id)?.handle.setModel?.(model)
    store.patch(db, id, { model })
    refresh(id)
  }

  // Live on a running provider, and for every later launch
  const setEffort = async (id: SessionId, effort: string) => {
    const s = session(id)
    if (s.provider !== "claude") {
      throw new Error("only claude sessions switch effort levels")
    }
    if (!isEffortLevel(effort)) {
      throw new Error(`unknown effort level ${effort}`)
    }
    if (s.effort === effort) {
      return
    }
    await providers.get(id)?.handle.setEffort?.(effort)
    store.patch(db, id, { effort })
    refresh(id)
  }

  // Async work as a command result
  const attempt = async (work: () => Promise<Json>): Promise<CommandResult> => {
    if (stopping) {
      return { error: "coordinator is stopping" }
    }
    try {
      return { result: await work() }
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e) }
    }
  }

  const run = (command: Command): Json => {
    switch (command.method) {
      case "create": {
        const id = createSession({
          provider: command.provider,
          role: "master",
          masterMode: command.masterMode ?? true,
          parentId: null,
          name: command.name || command.prompt.slice(0, 40) || "Master",
          icon: command.icon ?? null,
          cwd: command.cwd,
          model: command.model,
          effort: command.effort,
          permissionMode: command.permissionMode,
          accountId: command.accountId,
          configDir: command.configDir,
        })
        if (command.prompt) {
          sendAccepted(id, textOnly(command.prompt))
        }
        return { session: id }
      }
      case "send":
        return sendAccepted(command.session, command)
      case "interrupt": {
        const running = providers.get(command.session)
        if (!running) {
          throw new Error("session is not running")
        }
        activity.forget(command.session)
        running.handle.interrupt()
        return {}
      }
      case "answer": {
        const key = approvalKey(command.session, command.request)
        const { session: id, request, choice } = command
        const own = spawnApprovals.has(id, request)
        const running = providers.get(id)
        if (!approvals.has(key) || (!own && !running)) {
          throw new Error("approval is not pending")
        }
        const answer = {
          choice,
          ...(command.message === undefined ? {} : { message: command.message }),
          ...(command.updatedInput === undefined ? {} : { updatedInput: command.updatedInput }),
        }
        const taken = own ? spawnApprovals.answer(id, request, answer) : (running?.handle.answer(request, answer) ?? false)
        if (!taken) {
          throw new Error(`${choice} is not an offered choice`)
        }
        approvals.delete(key)
        chat(id, { kind: "permission-resolved", requestId: request, allowed: !REFUSALS.includes(choice) })
        return {}
      }
      case "close":
        family(command.session).forEach((id) => {
          stopOne(id, "the session was closed")
          store.patch(db, id, { closed: true })
          refresh(id)
        })
        return {}
      case "reopen":
        family(command.session)
          .filter((id) => !session(id).archived)
          .forEach((id) => {
            store.patch(db, id, { closed: false })
            refresh(id)
          })
        return {}
      case "archive":
        archive(command.session)
        return {}
      case "unarchive": {
        const { role, parentId } = session(command.session)
        if (role !== "worker") {
          throw new Error("only workers are archived")
        }
        // Closed with its master until that reopens
        store.patch(db, command.session, { archived: false, closed: parentId ? session(parentId).closed : false })
        refresh(command.session)
        return {}
      }
      case "rename": {
        const name = command.name.trim()
        session(command.session)
        if (name) {
          store.patch(db, command.session, { name })
          refresh(command.session)
        }
        return {}
      }
      // Workers before their master
      case "remove":
        family(command.session)
          .reverse()
          .forEach((id) => {
            const { parentId } = session(id)
            stopOne(id, "the session was removed")
            store.deleteSession(db, id)
            sessions.delete(id)
            media.forget(id)
            options.onRemoved?.(id)
            broadcast({ kind: "removed", session: id, parentId })
            setGroups(ungroupSession(groups, id))
          })
        return {}
      case "groups":
        setGroups(command.groups)
        return {}
      case "tool":
        throw new Error("tool calls go through hub.tool")
      case "move":
        throw new Error("moves go through hub.move")
      case "model":
        throw new Error("model switches go through hub.setModel")
      case "effort":
        throw new Error("effort switches go through hub.setEffort")
      case "configure":
        store.saveWorkerModels(db, command.workerModels)
        store.saveWorkerEfforts(db, command.workerEfforts)
        workerModels = command.workerModels
        workerEfforts = command.workerEfforts
        if (command.agentOptions !== undefined) {
          store.saveAgentOptions(db, command.agentOptions)
          agentOptions = command.agentOptions
        }
        return {}
      case "power":
        power.setMode(command.mode, command.initial === true)
        return {}
      case "lid":
        power.setLid(command.lid)
        return {}
      case "catalog":
        store.saveCatalog(db, command.catalog)
        catalog = command.catalog
        broadcast({ kind: "catalog", catalog })
        return {}
      case "usage":
        usage = command.usage
        broadcast({ kind: "usage", usage })
        return {}
      case "pairing":
      case "pairing-rotate":
      case "pairing-setup":
      case "pairing-pushes":
        throw new Error("pairing goes through the gateway")
      case "notes":
        return notes.list(command)
      case "note-add":
        return notes.add(command.note)
      case "note-remove":
        notes.remove(command.note)
        return {}
      case "note-promote":
        notes.promote(command.note)
        return {}
    }
  }

  return {
    command: (command: Command): CommandResult => {
      if (stopping) {
        return { error: "coordinator is stopping" }
      }
      try {
        return { result: run(command) }
      } catch (e) {
        return { error: e instanceof Error ? e.message : String(e) }
      }
    },

    // MCP tool call from a master or worker
    tool: (id: SessionId, name: string, input: Json, signal: AbortSignal) =>
      attempt(async () => (isNoteToolName(name) ? notes.run(id, name, input) : orchestration.run(id, name, input, signal))),

    move: (id: SessionId, accountId: AccountId, configDir: DirPath | null) => attempt(() => move(id, accountId, configDir).then(() => ({}))),

    setModel: (id: SessionId, model: string) => attempt(() => setModel(id, model).then(() => ({}))),

    setEffort: (id: SessionId, effort: string) => attempt(() => setEffort(id, effort).then(() => ({}))),

    // Snapshot and subscribe atomically
    subscribe: (send: Subscriber, budget = SNAPSHOT_BUDGET): Snapshot => {
      subscribers.add(send)
      const list = [...sessions.values()].sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id))
      // Newest sessions first, within budget
      let used = 0
      const histories = new Map(
        [...list].reverse().map((s): readonly [SessionId, SessionHistory] => {
          const h = loadHistory(db, s.id)
          used += Buffer.byteLength(JSON.stringify(h))
          return [s.id, used > budget ? { error: "history not included: the snapshot is over its size limit" } : h]
        }),
      )
      return {
        type: "snapshot",
        epoch,
        seq,
        sessions: list.map(live),
        unavailable,
        history: Object.fromEntries(list.map((s) => [s.id, histories.get(s.id)!])),
        approvals: [...approvals.values()],
        power: power.state(),
        groups,
      }
    },

    epoch,

    // Permanent listener, called synchronously in broadcast order
    observe: (observer: Observer) => {
      observers.add(observer)
      return () => {
        observers.delete(observer)
      }
    },

    // Pair with observe in one tick for a gapless snapshot
    state: (): HubState => ({
      epoch,
      seq,
      sessions: [...sessions.values()].sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id)).map(live),
      approvals: [...approvals.values()],
      power: power.state(),
      unavailable,
      catalog,
      usage,
      groups,
    }),

    // Last pushed by a desktop, null before any
    catalog: (): DesktopCatalog | null => catalog,

    // Null for an unknown session
    page: (id: SessionId, cursor: Cursor, limit: number): HistoryPage | null => (sessions.has(id) ? page(db, id, cursor, limit) : null),

    summary: (id: SessionId): Summary | null => (sessions.has(id) ? summary(db, id) : null),

    // Same path as the send command, without a socket
    send: (id: SessionId, message: UserMessage): Accepted => {
      if (stopping) {
        throw new Error("coordinator is stopping")
      }
      return sendAccepted(id, message)
    },

    media: (id: SessionId): ReadonlyArray<MediaItem> => media.list(id),

    // Servable media file for a session, or null
    resolveMedia: (id: SessionId, file: string): MediaItem | null => media.resolve(id, file),

    battery: (reading: Battery | null) => power.setBattery(reading),

    unsubscribe: (send: Subscriber) => {
      subscribers.delete(send)
    },

    // Graceful shutdown; idempotent
    shutdown: (): Promise<void> => {
      if (stopping) {
        return stopping
      }
      power.stop()
      const live = [...providers.entries()].map(([id, { handle }]) => {
        providers.delete(id)
        lose(id, "the coordinator stopped")
        cancelApprovals(id)
        return { id, closed: handle.close() }
      })
      // Includes sessions still closing
      const ending = [...live, ...[...closing.entries()].map(([id, closed]) => ({ id, closed }))]
      stopping = Promise.allSettled(ending.map((c) => c.closed)).then((results) =>
        results.forEach((r, i) => {
          if (r.status === "rejected") {
            console.error(`stopping ${ending[i]?.id}: ${r.reason}`)
          }
        }),
      )
      return stopping
    },
  }
}

export type Hub = ReturnType<typeof makeHub>
