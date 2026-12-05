// Sessions and keep awake backed by the coordinator.

import { Context, Effect, Layer, Schema } from "effect"
import path from "node:path"
import { activeAccountOf, DEFAULT_ACCOUNT } from "../../shared/accounts.ts"
import type { ChatEvent } from "../../shared/chat.ts"
import { Accepted, type Approval, type Command, Created, type LiveSession, type SessionHistory } from "../../shared/coordinator.ts"
import type { SessionGroup } from "../../shared/groups.ts"
import { asSessionId, type RequestId, type SessionId } from "../../shared/ids.ts"
import type { NewMaster, SessionView } from "../../shared/session.ts"
import { Accounts } from "../accounts/Accounts.ts"
import { defaultPowerConfig } from "../power/config.ts"
import { makePower, Power } from "../power/Power.ts"
import { Sessions, type SessionsShape } from "../sessions/Sessions.ts"
import { defaultMasterName, nextIcon } from "../sessions/naming.ts"
import { deleteClosedPrompt } from "../sessions/deleteClosed.ts"
import { SettingsStore } from "../settings/SettingsStore.ts"
import { Ui } from "../Ui.ts"
import { Usage } from "../usage/Usage.ts"
import { runtimeDir, socketPath } from "../../shared/runtime.ts"
import { AppPaths } from "../AppPaths.ts"
import { makeCoordinatorAccounts } from "./accounts.ts"
import { makeCatalogSync } from "./catalog.ts"
import { makeUsageSync } from "./usage.ts"
import { makeAlerts } from "./alerts.ts"
import { connect } from "./client.ts"
import { restartCoordinator, startCoordinator } from "./launch.ts"
import { buildVersion } from "../../shared/build.ts"
import { coordinatorSetup, scriptPath } from "./paths.ts"
import { makeNotes, Notes } from "./Notes.ts"
import { makePhone, Phone } from "./Phone.ts"
import { pick, view } from "./view.ts"
import { makeWorkerModelsSync } from "./workerModels.ts"

const approvalKey = (session: SessionId, request: RequestId) => `${session} ${request}`

export const deleteDetail = (workers: number) =>
  workers
    ? `This ends it and its ${workers} worker${workers === 1 ? "" : "s"} and removes them from Daycare.`
    : "This ends it and removes it from Daycare."

// Retained events as the renderer draws them
const restored = (h: SessionHistory): Array<ChatEvent> => {
  if ("error" in h) {
    return [{ kind: "error", message: h.error }]
  }
  return h.evicted ? [{ kind: "history-evicted" }, ...h.events] : [...h.events]
}

const make = (appVersion: string) =>
  Effect.gen(function* () {
    const ui = yield* Ui
    const settingsStore = yield* SettingsStore
    const accounts = yield* Accounts
    const usage = yield* Usage
    const { appRoot, home, userData } = yield* AppPaths
    const version = buildVersion(appVersion, scriptPath(appRoot))
    // Why the coordinator failed to start
    let launchError: string | null = null
    const setup = () => coordinatorSetup(appRoot, home)
    try {
      startCoordinator(setup(), home)
    } catch (e) {
      launchError = `Could not start the coordinator: ${e instanceof Error ? e.message : String(e)}`
      console.error(launchError)
    }
    const sessions = new Map<SessionId, SessionView>()
    const history = new Map<SessionId, Array<ChatEvent>>()
    const choices = new Map<string, ReadonlyArray<string>>()
    // Sessions whose provider is running
    const live = new Set<SessionId>()
    let groups: ReadonlyArray<SessionGroup> = []

    const trackGroups = (next: ReadonlyArray<SessionGroup>) => {
      groups = next
      ui.send("groups:changed", groups)
    }

    const upsert = (v: SessionView) => {
      const before = sessions.get(v.id)
      // Reopened sessions need their pane again
      const created = !before || (before.status === "closed" && v.status !== "closed")
      ui.send(created ? "session:created" : "session:update", v)
      sessions.set(v.id, v)
    }

    const track = (s: LiveSession) => {
      if (s.live) {
        live.add(s.id)
      } else {
        live.delete(s.id)
      }
      upsert(view(s))
    }

    // Appends; finished text replaces streamed fragments
    const cache = (id: SessionId, event: ChatEvent) => {
      const current = history.get(id) ?? []
      const list = event.kind === "text" ? current.filter((e) => !(e.kind === "text-delta" && e.block === event.block)) : current
      list.push(event)
      history.set(id, list)
    }

    const drop = (id: SessionId, parentId: SessionId | null) => {
      sessions.delete(id)
      live.delete(id)
      history.delete(id)
      ui.send("session:removed", { id, parentId })
    }

    const remember = (a: Approval) => choices.set(approvalKey(a.session, a.request), a.choices)

    const workerModels = makeWorkerModelsSync(settingsStore, (command) => client.request(command))
    const catalog = makeCatalogSync(settingsStore, accounts.configDir, (command) => client.request(command))
    const usageSync = makeUsageSync(usage, (command) => client.request(command))

    const power = yield* makePower({
      config: defaultPowerConfig(path.join(userData, "lid-release")),
      settings: settingsStore,
      request: (command) => client.request(command),
      settingsFile: path.join(userData, "settings.json"),
    })

    const alert = makeAlerts({ ui, usage, session: (id) => sessions.get(id) })

    const client = connect(socketPath(runtimeDir(process.env)), version, {
      status: (status) => {
        ui.send("coordinator:status", status.state === "unavailable" && launchError ? { state: "unavailable", message: launchError } : status)
        if (status.state === "connected") {
          void Effect.runFork(workerModels.pushCurrent)
          void Effect.runFork(catalog.pushCurrent)
          void Effect.runFork(usageSync.pushCurrent)
          power.onConnect()
        }
        if (status.state === "unavailable") {
          power.onDisconnect()
        }
      },
      snapshot: (snapshot) => {
        // Deleted while this window was away
        const present = new Set(snapshot.sessions.map((s) => s.id))
        ;[...sessions.values()].filter((v) => !present.has(v.id)).forEach((v) => drop(v.id, v.parentId))
        snapshot.sessions.forEach(track)
        Object.entries(snapshot.history).forEach(([raw, h]) => {
          const id = asSessionId(raw)
          const events = restored(h)
          history.set(id, events)
          ui.send("chat:reset", { id, events })
        })
        choices.clear()
        snapshot.approvals.forEach(remember)
        power.onState(snapshot.power)
        trackGroups(snapshot.groups)
        void Effect.runFork(coordinatorAccounts.rehome(snapshot.sessions))
      },
      event: (event) => {
        alert(event)
        switch (event.kind) {
          case "session":
            track(event.session)
            return
          case "approval":
            remember(event.approval)
            return
          case "removed":
            drop(event.session, event.parentId)
            return
          case "chat":
            if (event.event.kind === "permission-resolved") {
              choices.delete(approvalKey(event.session, event.event.requestId))
            }
            cache(event.session, event.event)
            ui.send("chat:event", { id: event.session, event: event.event })
            return
          case "power":
            power.onState(event.power)
            return
          case "groups":
            trackGroups(event.groups)
            return
          case "notes":
            ui.send("notes:changed", { mission: event.mission, project: event.project })
            return
          case "media":
          case "catalog":
          case "usage":
            return
        }
      },
    })
    yield* Effect.addFinalizer(() => Effect.sync(client.close))
    yield* workerModels.follow
    yield* catalog.follow
    yield* usageSync.follow

    const request = (command: Command) => Effect.promise(() => client.request(command))

    const coordinatorAccounts = makeCoordinatorAccounts({
      settings: settingsStore,
      ui,
      accounts,
      request,
      sessions: () => [...sessions.values()],
      isLive: (id) => live.has(id),
    })

    // Name and sprite, as the in-Electron path picks
    const createMaster = (options: NewMaster): Effect.Effect<SessionView> => {
      const provider = options.provider ?? "claude"
      const all = [...sessions.values()]
      return Effect.gen(function* () {
        const current = yield* settingsStore.get
        // Accounts and the model and effort settings apply to Claude only
        const accountId = provider === "claude" ? activeAccountOf(current) : DEFAULT_ACCOUNT
        const result = yield* request({
          method: "create",
          provider,
          cwd: options.cwd,
          prompt: options.task,
          name:
            options.name ||
            defaultMasterName({
              cwd: options.cwd,
              taken: new Set(all.map((v) => v.name)),
              randomNames: current.randomNames,
              locationLabel: current.locations.find((l) => l.path === options.cwd)?.label,
            }),
          icon: nextIcon(new Set(all.filter((v) => v.role === "master").map((v) => v.icon)), current.iconPack),
          model: provider === "claude" ? options.model || null : null,
          effort: provider === "claude" ? options.effort || null : null,
          permissionMode: options.permissionMode,
          masterMode: options.masterMode,
          accountId,
          configDir: yield* accounts.configDir(accountId),
        })
        const { session } = yield* Schema.decodeUnknownEffect(Created)(result).pipe(Effect.orDie)
        const created = sessions.get(session)
        if (!created) {
          return yield* Effect.die(new Error("coordinator did not report the new session"))
        }
        return created
      })
    }

    const service: SessionsShape = {
      ...coordinatorAccounts.actions,
      list: Effect.sync(() => [...sessions.values()]),
      get: (id) => Effect.sync(() => sessions.get(id) ?? null),
      createMaster,
      rename: (id, name) => request({ method: "rename", session: id, name }).pipe(Effect.asVoid),
      groups: Effect.sync(() => groups),
      setGroups: (next) => request({ method: "groups", groups: next }).pipe(Effect.asVoid),
      close: (id) => request({ method: "close", session: id }).pipe(Effect.asVoid),
      reopen: (id) => request({ method: "reopen", session: id }).pipe(Effect.asVoid),
      archive: (id) => request({ method: "archive", session: id }).pipe(Effect.asVoid),
      unarchive: (id) => request({ method: "unarchive", session: id }).pipe(Effect.asVoid),
      // Asks first, except for an unused master
      remove: (id) =>
        Effect.gen(function* () {
          const s = sessions.get(id)
          if (!s) {
            return
          }
          const workers = s.role === "master" ? [...sessions.values()].filter((w) => w.parentId === id).length : 0
          const pristine = s.role === "master" && !s.hadTurn && workers === 0
          const ok = pristine || (yield* ui.confirm({ message: `Delete ${s.name}?`, detail: deleteDetail(workers), confirmLabel: "Delete" }))
          if (ok) {
            yield* request({ method: "remove", session: id })
          }
        }),
      removeClosed: Effect.gen(function* () {
        const closed = [...sessions.values()].filter((s) => s.role === "master" && s.status === "closed")
        if (!closed.length || !(yield* ui.confirm(deleteClosedPrompt(closed.length)))) {
          return
        }
        yield* Effect.forEach(closed, (s) => request({ method: "remove", session: s.id }), { discard: true })
      }),
      // Resolves on coordinator acceptance, not provider delivery
      chatSend: (id, text, images, files) =>
        request({ method: "send", session: id, text, images, files }).pipe(Effect.flatMap(Schema.decodeUnknownEffect(Accepted)), Effect.orDie, Effect.asVoid),
      chatInterrupt: (id) => request({ method: "interrupt", session: id }).pipe(Effect.asVoid),
      setModel: (id, model) => request({ method: "model", session: id, model }).pipe(Effect.asVoid),
      setEffort: (id, effort) => request({ method: "effort", session: id, effort }).pipe(Effect.asVoid),
      chatRespond: (id, requestId, decision) => {
        const choice = pick(choices.get(approvalKey(id, requestId)) ?? [], decision)
        if (choice === null) {
          return Effect.succeed(false)
        }
        const command: Command = {
          method: "answer",
          session: id,
          request: requestId,
          choice,
          ...(decision.message === undefined ? {} : { message: decision.message }),
          ...(decision.updatedInput === undefined ? {} : { updatedInput: decision.updatedInput }),
        }
        return Effect.tryPromise(() => client.request(command)).pipe(
          Effect.as(true),
          Effect.orElseSucceed(() => false),
        )
      },
      chatHistory: (id) => Effect.sync(() => history.get(id) ?? []),
      restartCoordinator: Effect.tryPromise(() => restartCoordinator(setup(), home)).pipe(
        Effect.tap(() =>
          Effect.sync(() => {
            launchError = null
          }),
        ),
        Effect.orDie,
      ),
      projectDirs: Effect.gen(function* () {
        const current = yield* settingsStore.get
        const dirs = [...[...sessions.values()].map((s) => s.cwd), ...current.locations.map((l) => l.path)]
        return [...new Set(dirs.filter(Boolean))]
      }),
    }

    const ask = (command: Command) => client.request(command)
    return { service, power: power.service, phone: makePhone(ask), notes: makeNotes(ask) }
  })

// Sessions, Power, Phone and Notes share one coordinator connection
export const coordinatorSessions = (version: string) =>
  Layer.effectContext(
    make(version).pipe(
      Effect.map(({ service, power, phone, notes }) =>
        Context.make(Sessions, service).pipe(Context.add(Power, power), Context.add(Phone, phone), Context.add(Notes, notes)),
      ),
    ),
  )
