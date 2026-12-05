import type { ChatImage } from "../shared/images.ts"
import { type AccountId, asFilePath, type FilePath, type RequestId, type SessionId, type SkillId } from "../shared/ids.ts"
import type { Bridge, EventChannel, Events, InvokeChannel, InvokePayload, InvokeResult } from "../shared/ipc.ts"
import type { PermissionDecision } from "../shared/ipc.ts"
import type { NewMaster } from "../shared/session.ts"
import type { Settings } from "../shared/settings.ts"
import type { SkillState } from "../shared/skills.ts"

declare global {
  interface Window {
    readonly daycare: Bridge
  }
}

const bridge = window.daycare

const call =
  <C extends InvokeChannel>(channel: C) =>
  (payload: InvokePayload<C>): Promise<InvokeResult[C]> =>
    bridge.invoke(channel, payload)

const ask =
  <C extends InvokeChannel>(channel: C) =>
  (): Promise<InvokeResult[C]> =>
    bridge.invoke(channel, undefined as InvokePayload<C>)

const on =
  <C extends EventChannel>(channel: C) =>
  (listener: (payload: Events[C]) => void): (() => void) =>
    bridge.on(channel, listener)

export const api = {
  defaults: ask("app:defaults"),
  getSettings: ask("settings:get"),
  setSettings: (patch: Partial<Settings>) => bridge.invoke("settings:set", patch),
  pickFolder: ask("dialog:pick-folder"),
  pickLocation: call("dialog:pick-location"),
  openFinder: call("open:finder"),
  openVSCode: call("open:vscode"),
  githubPage: call("project:github"),
  runCommand: call("open:command"),
  openUrl: call("open:url"),
  updateInfo: ask("update:info"),
  runUpdate: call("update:run"),
  onUpdateLog: on("update:log"),
  getUsage: ask("usage:get"),
  refreshUsage: ask("usage:refresh"),
  restartCoordinator: ask("coordinator:restart"),
  toggleFullScreen: ask("window:fullscreen"),
  onUsage: on("usage:update"),

  listAccounts: ask("accounts:list"),
  addAccount: call("accounts:add"),
  removeAccount: call("accounts:remove"),
  switchAccount: call("accounts:switch"),
  loginAccount: call("accounts:login"),
  loginCode: (id: AccountId, code: string) => bridge.invoke("accounts:login-code", { id, code }),
  cancelLogin: call("accounts:login-cancel"),
  onLogin: on("account:login"),

  listSessions: ask("session:list"),
  createMaster: (options: NewMaster) => bridge.invoke("master:create", options),
  rename: (id: SessionId, name: string) => bridge.invoke("session:rename", { id, name }),
  closeSession: call("session:close"),
  reopenSession: call("session:reopen"),
  archiveSession: call("session:archive"),
  unarchiveSession: call("session:unarchive"),
  deleteSession: call("session:delete"),
  deleteClosedSessions: ask("session:delete-closed"),
  sessionMenu: call("session:menu"),
  listGroups: ask("groups:list"),
  setGroups: call("groups:set"),
  onGroups: on("groups:changed"),
  listNotes: call("notes:list"),
  addNote: call("notes:add"),
  removeNote: call("notes:remove"),
  promoteNote: call("notes:promote"),
  onNotes: on("notes:changed"),
  onCreated: on("session:created"),
  onUpdate: on("session:update"),
  onRemoved: on("session:removed"),
  onBeginRename: on("session:begin-rename"),
  onCloseShortcut: on("shortcut:close"),

  feedAccounts: ask("feed:accounts"),
  feedSignIn: call("feed:sign-in"),
  feedDisconnect: call("feed:disconnect"),
  onFeedAccounts: on("feed:accounts"),

  powerStatus: ask("power:status"),
  setPowerMode: call("power:mode"),
  powerRestore: ask("power:restore"),
  powerDismissError: ask("power:dismiss-error"),
  onPower: on("power:update"),

  phonePairing: ask("phone:pairing"),
  phoneRotate: ask("phone:rotate"),
  phoneSetup: ask("phone:setup"),
  phoneSetPushes: call("phone:pushes"),

  listSkills: ask("skills:list"),
  setSkillState: (id: SkillId, state: SkillState) => bridge.invoke("skills:set", { id, state }),
  setSkillPlugin: (id: SkillId, enabled: boolean) => bridge.invoke("skills:plugin", { id, enabled }),
  restoreSkill: (id: SkillId) => bridge.invoke("skills:restore", { id }),

  resolvePaths: call("attachment:resolve"),
  openLink: call("attachment:open-url"),
  openPath: call("attachment:open"),
  revealPath: call("attachment:reveal"),

  chatSend: (id: SessionId, text: string, images: ReadonlyArray<ChatImage>, files: ReadonlyArray<FilePath>) =>
    bridge.invoke("chat:send", { id, text, images, files }),
  saveFile: call("chat:save-file"),
  pathForFile: (file: File): FilePath | null => {
    const path = bridge.pathForFile(file)
    return path ? asFilePath(path) : null
  },
  chatInterrupt: call("chat:interrupt"),
  chatModel: (id: SessionId, model: string) => bridge.invoke("chat:model", { id, model }),
  chatEffort: (id: SessionId, effort: string) => bridge.invoke("chat:effort", { id, effort }),
  chatPermission: (id: SessionId, requestId: RequestId, decision: PermissionDecision) =>
    bridge.invoke("chat:permission", { id, requestId, decision }),
  chatHistory: call("chat:history"),
  onChatEvent: on("chat:event"),
  onChatReset: on("chat:reset"),
  onCoordinatorStatus: on("coordinator:status"),
}
