// IPC handlers, each payload decoded first.

import { Effect, Layer, Schema } from "effect"
import { dialog, ipcMain, shell } from "electron"
import { execFile } from "node:child_process"
import path from "node:path"
import { asDirPath, type DirPath } from "../../shared/ids.ts"
import { Invoke, type InvokeChannel, type InvokePayload, type InvokeResult } from "../../shared/ipc.ts"
import { Accounts } from "../accounts/Accounts.ts"
import { isRunnablePath } from "../../shared/media.ts"
import { handleMedia, MediaAllowlist } from "../attachments/MediaProtocol.ts"
import { existingPath, resolveMentions } from "../attachments/paths.ts"
import { saveAttachment } from "../attachments/saved.ts"
import { validateUrl } from "../attachments/urls.ts"
import { AppPaths } from "../AppPaths.ts"
import { Ui } from "../Ui.ts"
import { prepareFiles } from "../chat/files.ts"
import { FeedAccounts } from "../feed/FeedAccounts.ts"
import { prepareImages } from "../chat/images.ts"
import { runCommand } from "../projects/command.ts"
import { githubPage } from "../projects/github.ts"
import { Notes } from "../coordinator/Notes.ts"
import { Phone } from "../coordinator/Phone.ts"
import { Power } from "../power/Power.ts"
import { ClaudeBinary } from "../sessions/Claude.ts"
import { Sessions } from "../sessions/Sessions.ts"
import { SettingsStore } from "../settings/SettingsStore.ts"
import { Skills } from "../skills/Skills.ts"
import { Updater } from "../updater/Updater.ts"
import { Usage } from "../usage/Usage.ts"
import { downscale } from "./downscale.ts"
import { MainWindow } from "./Window.ts"
import { showLocationMenu } from "./locationMenu.ts"
import { showSessionMenu } from "./sessionMenu.ts"

type Handlers = { readonly [C in InvokeChannel]: (payload: InvokePayload<C>) => Effect.Effect<InvokeResult[C], { readonly message: string }> }

export const Ipc = Layer.effectDiscard(
  Effect.gen(function* () {
    const sessions = yield* Sessions
    const settings = yield* SettingsStore
    const usage = yield* Usage
    const accounts = yield* Accounts
    const power = yield* Power
    const feed = yield* FeedAccounts
    const phone = yield* Phone
    const notes = yield* Notes
    const skills = yield* Skills
    const updater = yield* Updater
    const ui = yield* Ui
    const claude = yield* ClaudeBinary
    const { home, userData } = yield* AppPaths
    const { win } = yield* MainWindow

    const withProjectDirs = <A, E>(f: (dirs: ReadonlyArray<DirPath>) => Effect.Effect<A, E>) => Effect.flatMap(sessions.projectDirs, f)

    const sessionMenu = showSessionMenu(sessions, ui, win)
    const locationMenu = showLocationMenu(win, settings.get)

    const media = new MediaAllowlist()
    handleMedia(media)

    const handlers: Handlers = {
      "app:defaults": () => Effect.succeed({ cwd: home, claude: claude.path }),
      "settings:get": () => settings.get,
      "settings:set": (patch) => settings.update(patch),
      "dialog:pick-folder": () =>
        Effect.promise(() => dialog.showOpenDialog(win, { properties: ["openDirectory"] })).pipe(
          Effect.map((r) => {
            const picked = r.canceled ? undefined : r.filePaths[0]
            return picked ? asDirPath(picked) : null
          }),
        ),
      "dialog:pick-location": locationMenu,
      "open:finder": (dir) => Effect.promise(() => shell.openPath(dir)).pipe(Effect.asVoid),
      // VS Code CLI on the login PATH, else the app
      "open:vscode": (dir) =>
        Effect.sync(() => {
          execFile("/bin/zsh", ["-lc", "code ."], { cwd: dir }, (err) => {
            if (err) {
              execFile("open", ["-a", "Visual Studio Code", dir])
            }
          })
        }),
      "project:github": (dir) => Effect.promise(() => githubPage(dir)),
      "open:command": ({ dir, index }) =>
        settings.get.pipe(
          Effect.map((s) => s.customButtons[index]),
          Effect.flatMap((button) => (button ? Effect.sync(() => runCommand(dir, button.command)) : Effect.void)),
        ),
      "open:url": (url) => (url.startsWith("https://") ? Effect.promise(() => shell.openExternal(url)) : Effect.void),
      "update:info": () => updater.info,
      "update:run": (source) => updater.run(source),
      "usage:get": () => usage.get,
      "usage:refresh": () => usage.refresh({ manual: true }),

      "accounts:list": () => accounts.list,
      "accounts:add": (label) => accounts.add(label),
      "accounts:remove": (id) => sessions.removeAccount(id),
      "accounts:switch": (id) => sessions.switchAccount(id),
      "accounts:login": (id) => accounts.login(id),
      "accounts:login-code": ({ id, code }) => accounts.loginCode(id, code),
      "accounts:login-cancel": (id) => accounts.cancelLogin(id),

      "session:list": () => sessions.list,
      "master:create": (options) => sessions.createMaster(options),
      "session:rename": ({ id, name }) => sessions.rename(id, name),
      "session:close": (id) => sessions.close(id),
      "session:reopen": (id) => sessions.reopen(id),
      "session:archive": (id) => sessions.archive(id),
      "session:unarchive": (id) => sessions.unarchive(id),
      "session:delete": (id) => sessions.remove(id),
      "session:delete-closed": () => sessions.removeClosed,
      "session:menu": sessionMenu,
      "groups:list": () => sessions.groups,
      "groups:set": (groups) => sessions.setGroups(groups),
      "coordinator:restart": () => sessions.restartCoordinator,
      "window:fullscreen": () => Effect.sync(() => win.setFullScreen(!win.isFullScreen())),

      "feed:accounts": () => feed.list,
      "feed:sign-in": (id) => feed.signIn(id),
      "feed:disconnect": (id) => feed.disconnect(id),

      "power:status": () => power.status,
      "power:mode": (mode) => power.setMode(mode),
      "power:restore": () => power.restore,
      "power:dismiss-error": () => power.dismissError,

      "phone:pairing": () => phone.pairing,
      "phone:rotate": () => phone.rotate,
      "phone:setup": () => phone.setup,
      "phone:pushes": (enabled) => phone.setPushes(enabled),

      "notes:list": (query) => notes.list(query),
      "notes:add": (note) => notes.add(note),
      "notes:remove": (id) => notes.remove(id),
      "notes:promote": (id) => notes.promote(id),

      "skills:list": () => withProjectDirs((dirs) => skills.list(dirs)),
      "skills:set": (input) => withProjectDirs((dirs) => skills.setState(input, dirs)),
      "skills:plugin": (input) => withProjectDirs((dirs) => skills.setPlugin(input, dirs)),
      "skills:restore": (input) => withProjectDirs((dirs) => skills.restore(input, dirs)),

      "attachment:resolve": (req) =>
        resolveMentions(req, home).pipe(Effect.tap((found) => Effect.sync(() => found.forEach((r) => media.allow(r.path))))),
      "attachment:open-url": (raw) =>
        validateUrl(raw).pipe(Effect.flatMap((url) => Effect.promise(() => shell.openExternal(url)))),
      // Folders open in Finder; runnable files are only revealed
      "attachment:open": (raw) =>
        existingPath(raw, home).pipe(
          Effect.flatMap((found) =>
            !found.isDir && isRunnablePath(found.path)
              ? Effect.sync(() => shell.showItemInFolder(found.path))
              : Effect.promise(() => shell.openPath(found.path)).pipe(
                  Effect.flatMap((err) => (err ? Effect.fail({ message: err }) : Effect.void)),
                ),
          ),
        ),
      "attachment:reveal": (raw) => existingPath(raw, home).pipe(Effect.map((found) => shell.showItemInFolder(found.path))),

      "chat:send": ({ id, text, images, files }) =>
        Effect.all([prepareImages(images, downscale), prepareFiles(files, home)]).pipe(
          Effect.flatMap(([readyImages, readyFiles]) => sessions.chatSend(id, text, readyImages, readyFiles)),
        ),
      "chat:save-file": (req) => saveAttachment(asDirPath(path.join(userData, "attachments")), req),
      "chat:interrupt": (id) => sessions.chatInterrupt(id),
      "chat:model": ({ id, model }) => sessions.setModel(id, model),
      "chat:effort": ({ id, effort }) => sessions.setEffort(id, effort),
      "chat:permission": ({ id, requestId, decision }) => sessions.chatRespond(id, requestId, decision),
      "chat:history": (id) => sessions.chatHistory(id),
    }

    // Failures reject with their message
    const handleInvoke = <C extends InvokeChannel>(channel: C) => {
      const decode = Schema.decodeUnknownEffect(Invoke[channel])
      const handler: Handlers[C] = handlers[channel]
      ipcMain.handle(channel, (_event, payload: unknown) =>
        Effect.runPromise(decode(payload).pipe(Effect.flatMap(handler), Effect.mapError((e) => new Error(e.message)))),
      )
    }

    const invokeChannels = Object.keys(Invoke) as Array<InvokeChannel>
    invokeChannels.forEach(handleInvoke)

    yield* Effect.addFinalizer(() => Effect.sync(() => invokeChannels.forEach((channel) => ipcMain.removeHandler(channel))))
  }),
)
