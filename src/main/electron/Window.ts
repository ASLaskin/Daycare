// The main app window, destroyed with the app scope.

import { app, BrowserWindow } from "electron"
import { Context, Effect, Layer, Stream } from "effect"
import path from "node:path"
import { type Settings, type WindowMaterial, windowOpacityOf } from "../../shared/settings.ts"
import { AppPaths } from "../AppPaths.ts"
import { SettingsStore } from "../settings/SettingsStore.ts"

type Vibrancy = Exclude<WindowMaterial, "off"> | null

const vibrancyOf = (s: Settings): Vibrancy => (s.windowMaterial !== "off" && windowOpacityOf(s) < 1 ? s.windowMaterial : null)

export class MainWindow extends Context.Service<MainWindow, { readonly win: BrowserWindow }>()("daycare/MainWindow") {
  static readonly layer = Layer.effect(
    MainWindow,
    Effect.gen(function* () {
      const { appRoot } = yield* AppPaths
      const settings = yield* SettingsStore
      const initial = yield* settings.get
      const vibrancy = vibrancyOf(initial)
      yield* Effect.promise(() => app.whenReady())
      const win = yield* Effect.acquireRelease(
        Effect.sync(
          () =>
            new BrowserWindow({
              width: 1600,
              height: 1000,
              minWidth: 900,
              minHeight: 600,
              // The page paints the theme background at the chosen opacity
              transparent: true,
              backgroundColor: "#00000000",
              ...(vibrancy ? { vibrancy } : {}),
              visualEffectState: "active",
              show: false,
              titleBarStyle: "hiddenInset",
              webPreferences: {
                preload: path.join(appRoot, "dist", "preload.js"),
                contextIsolation: true,
                nodeIntegration: false,
                sandbox: true,
                webviewTag: true,
              },
            }),
        ),
        (win) =>
          Effect.sync(() => {
            if (!win.isDestroyed()) {
              win.destroy()
            }
          }),
      )
      win.once("ready-to-show", () => win.show())
      // Blur follows the window settings
      yield* settings.changes.pipe(
        Effect.flatMap((changes) =>
          changes.pipe(
            Stream.map(vibrancyOf),
            Stream.changesWith((a, b) => a === b),
            Stream.runForEach((vibrancy) =>
              Effect.sync(() => {
                if (!win.isDestroyed()) {
                  win.setVibrancy(vibrancy)
                }
              }),
            ),
          ),
        ),
        Effect.forkScoped,
      )
      return MainWindow.of({ win })
    }),
  )
}
