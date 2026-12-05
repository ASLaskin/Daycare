import { describe, expect, test } from "bun:test"
import { Effect, Layer } from "effect"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { AppPaths } from "../src/main/AppPaths.ts"
import { SettingsStore } from "../src/main/settings/SettingsStore.ts"
import { asDirPath, type DirPath } from "../src/shared/ids.ts"
import { baseSettings, mergeSettings, type Settings, windowOpacityOf } from "../src/shared/settings.ts"

const defaults: Settings = { ...baseSettings, locations: [{ label: "Home", path: asDirPath("/home") }] }

describe("mergeSettings", () => {
  test("keeps valid fields and drops invalid ones", () => {
    const merged = mergeSettings(defaults, { masterModel: "sonnet", layout: "diagonal", maxCols: 2.5, splits: { stack: 40 } })
    expect(merged.masterModel).toBe("sonnet")
    expect(merged.layout).toBe("stack")
    expect(merged.maxCols).toBe(4)
    expect(merged.splits).toEqual({ stack: 40 })
  })

  test("subagents are allowed without confirming, and Code Mode is off, by default", () => {
    expect([defaults.confirmSubagents, defaults.codeMode]).toEqual([false, false])
  })

  test("drops the removed ooga booga setting from older files", () => {
    expect(mergeSettings(defaults, { oogaBooga: true, masterModel: "haiku" })).toEqual({ ...defaults, masterModel: "haiku" })
  })

  test("ignores unknown keys and non-objects", () => {
    expect(mergeSettings(defaults, { nope: true })).toEqual(defaults)
    expect(mergeSettings(defaults, "garbage")).toEqual(defaults)
    expect(mergeSettings(defaults, null)).toEqual(defaults)
  })
})

describe("SettingsStore", () => {
  const withStore = <A>(userData: DirPath, body: Effect.Effect<A, never, SettingsStore>) =>
    Effect.runPromise(
      body.pipe(
        Effect.provide(
          SettingsStore.layer.pipe(Layer.provide(Layer.succeed(AppPaths, AppPaths.of({ userData, appRoot: userData, home: userData })))),
        ),
      ),
    )

  test("starts from defaults, saves a patch, and reads it back on the next launch", async () => {
    const userData = asDirPath(fs.mkdtempSync(path.join(os.tmpdir(), "daycare-settings-")))
    const first = await withStore(userData, SettingsStore.use((s) => s.get))
    expect(first.masterModel).toBe("opus")
    expect(first.locations).toEqual([{ label: "Home", path: userData }])
    await withStore(userData, SettingsStore.use((s) => s.update({ masterModel: "haiku", layout: "nope" })))
    const again = await withStore(userData, SettingsStore.use((s) => s.get))
    expect([again.masterModel, again.layout]).toEqual(["haiku", "stack"])
  })

  test("a corrupt file falls back to defaults", async () => {
    const userData = asDirPath(fs.mkdtempSync(path.join(os.tmpdir(), "daycare-settings-")))
    fs.writeFileSync(path.join(userData, "settings.json"), "{ nope")
    expect((await withStore(userData, SettingsStore.use((s) => s.get))).masterModel).toBe("opus")
  })

  test("an older file's model becomes the master model", async () => {
    const userData = asDirPath(fs.mkdtempSync(path.join(os.tmpdir(), "daycare-settings-")))
    fs.writeFileSync(path.join(userData, "settings.json"), JSON.stringify({ model: "haiku" }))
    const s = await withStore(userData, SettingsStore.use((st) => st.get))
    expect([s.masterModel, s.workerModel, s.autoWorkerModel]).toEqual(["haiku", "master", false])
    expect([s.masterEffort, s.workerEffort, s.autoWorkerEffort]).toEqual(["", "master", false])
  })
})

describe("windowOpacityOf", () => {
  test("keeps the window from going fully see through or past solid", () => {
    expect(windowOpacityOf({ windowOpacity: 0 })).toBe(0.3)
    expect(windowOpacityOf({ windowOpacity: 0.6 })).toBe(0.6)
    expect(windowOpacityOf({ windowOpacity: 4 })).toBe(1)
  })
})
