// App settings schema, defaults and merging.

import { Option, Schema } from "effect"
import { Account, DEFAULT_ACCOUNT } from "./accounts.ts"
import { AccountId, DirPath, ThemeId } from "./ids.ts"
import { IconPack } from "./icons.ts"
import { CLAUDE_DEFAULT_EFFORT } from "./efforts.ts"
import { isJsonObject, type Json } from "./json.ts"
import { SAME_AS_MASTER } from "./models.ts"
import { PermissionMode, Provider } from "./session.ts"
import { KeyCombo } from "./shortcuts/combo.ts"
import { GRAPHITE } from "./theme/builtins.ts"
import { BuiltinButton, CustomButton } from "./topButtons.ts"
import { CustomThemes, ThemeDraft } from "./theme/themes.ts"

export const Location = Schema.Struct({ label: Schema.String, path: DirPath })
export type Location = typeof Location.Type

export const KeepAwake = Schema.Literals(["off", "while-running", "always"])
export type KeepAwake = typeof KeepAwake.Type
// Coordinator mode until a client sets one
export const DEFAULT_KEEP_AWAKE: KeepAwake = "while-running"

export const AppIcon = Schema.Literals(["random", "block", "sleepybot", "house"])
export const Motion = Schema.Literals(["off", "fast", "normal", "slow"])
export const Font = Schema.Literals(["system", "inter", "grotesk", "nunito", "fraunces", "mono"])
export const MonoFont = Schema.Literals(["system", "jetbrains", "fira", "plex", "space", "pixel"])
export const RailTab = Schema.Literals(["skills", "attachments", "archived", "notes", "reels"])
export type RailTab = typeof RailTab.Type
export const FeedTab = Schema.Literals(["reels", "shorts"])
export type FeedTab = typeof FeedTab.Type
export const WindowStyle = Schema.Literals(["uniform", "panels", "clear"])
// macOS blur material behind a see through window
export const WindowMaterial = Schema.Literals(["off", "under-window", "hud", "sidebar", "popover", "fullscreen-ui"])
export type WindowMaterial = typeof WindowMaterial.Type
export const Layout = Schema.Literals(["stack", "side", "columns", "grid"])
export type Layout = typeof Layout.Type

export const Settings = Schema.Struct({
  askOnNew: Schema.Boolean,
  // New sessions start as masters; false starts plain chats
  newMasterMode: Schema.Boolean,
  randomNames: Schema.Boolean,
  doneSounds: Schema.Boolean,
  showIcons: Schema.Boolean,
  iconPack: IconPack,
  showContext: Schema.Boolean,
  defaultLocation: Schema.Int,
  masterModel: Schema.String,
  // Plain chat sessions, without master mode
  chatModel: Schema.String,
  workerModel: Schema.String,
  autoWorkerModel: Schema.Boolean,
  masterEffort: Schema.String,
  chatEffort: Schema.String,
  workerEffort: Schema.String,
  autoWorkerEffort: Schema.Boolean,
  permissionMode: PermissionMode,
  // Each spawn waits for the user's approval
  confirmSubagents: Schema.Boolean,
  // Sets CLAUDE_CODE_EXPERIMENTAL_CODE_MODE for claude children
  codeMode: Schema.Boolean,
  // Coordinator only
  provider: Provider,
  // Desktop only; the keep awake mode lives in the coordinator
  keepAwakeLidClosed: Schema.Boolean,
  appIcon: AppIcon,
  railOpen: Schema.Boolean,
  railTab: RailTab,
  contextScale: Schema.Finite,
  contextLimit: Schema.Finite,
  motion: Motion,
  font: Font,
  monoFont: MonoFont,
  // Window background opacity, 1 is solid
  windowOpacity: Schema.Finite,
  windowStyle: WindowStyle,
  // How much panels stand out from the background, 0 to 0.6
  windowTint: Schema.Finite,
  windowMaterial: WindowMaterial,
  // Built in or custom theme id, or the draft
  theme: ThemeId,
  customThemes: CustomThemes,
  themeDraft: Schema.NullOr(ThemeDraft),
  layout: Layout,
  // Master share per layout preset, in percent
  splits: Schema.Record(Schema.String, Schema.Finite),
  sidebarWidth: Schema.Finite,
  sidebarCollapsed: Schema.Boolean,
  railWidth: Schema.Finite,
  // Page shown in the Reels rail page
  feedTab: FeedTab,
  zoomDblClick: Schema.Boolean,
  maxCols: Schema.Int,
  stageGap: Schema.Finite,
  // Rebound keys by shortcut id; missing ids use defaults
  shortcuts: Schema.Record(Schema.String, KeyCombo),
  locations: Schema.Array(Location),
  hiddenButtons: Schema.Array(BuiltinButton),
  customButtons: Schema.Array(CustomButton),
  // Added accounts; Default is implicit
  accounts: Schema.Array(Account),
  activeAccount: AccountId,
})
export type Settings = typeof Settings.Type

// Defaults without machine specific locations
export const baseSettings: Omit<Settings, "locations"> = {
  askOnNew: false,
  newMasterMode: true,
  randomNames: true,
  doneSounds: true,
  showIcons: true,
  iconPack: "pokemon",
  showContext: true,
  defaultLocation: 0,
  masterModel: "opus",
  chatModel: "opus",
  workerModel: SAME_AS_MASTER.id,
  autoWorkerModel: false,
  masterEffort: CLAUDE_DEFAULT_EFFORT.id,
  chatEffort: CLAUDE_DEFAULT_EFFORT.id,
  workerEffort: SAME_AS_MASTER.id,
  autoWorkerEffort: false,
  permissionMode: "default",
  confirmSubagents: false,
  codeMode: false,
  provider: "claude",
  keepAwakeLidClosed: false,
  appIcon: "random",
  railOpen: false,
  railTab: "skills",
  contextScale: 500000,
  contextLimit: 150000,
  motion: "normal",
  font: "system",
  monoFont: "system",
  windowOpacity: 1,
  windowStyle: "uniform",
  windowTint: 0.15,
  windowMaterial: "off",
  theme: GRAPHITE.id,
  customThemes: [],
  themeDraft: null,
  layout: "stack",
  splits: {},
  sidebarWidth: 288,
  sidebarCollapsed: false,
  railWidth: 252,
  feedTab: "reels",
  zoomDblClick: true,
  maxCols: 4,
  stageGap: 10,
  shortcuts: {},
  hiddenButtons: [],
  customButtons: [],
  accounts: [],
  activeAccount: DEFAULT_ACCOUNT,
}

const MIN_WINDOW_OPACITY = 0.1
const MAX_WINDOW_TINT = 0.6

export const windowOpacityOf = (s: Pick<Settings, "windowOpacity">) => Math.min(1, Math.max(MIN_WINDOW_OPACITY, s.windowOpacity))

export const windowTintOf = (s: Pick<Settings, "windowTint">) => Math.min(MAX_WINDOW_TINT, Math.max(0, s.windowTint))

// Defaults overlaid with each decodable field of raw
export const mergeSettings = (defaults: Settings, raw: Json | undefined): Settings => {
  if (!isJsonObject(raw)) {
    return defaults
  }
  const input = raw
  const decoded = Object.entries(Settings.fields)
    .filter(([key]) => key in input)
    .flatMap(([key, schema]) => {
      const value = Schema.decodeUnknownOption(schema)(input[key])
      return Option.isSome(value) ? [[key, value.value] as const] : []
    })
  return { ...defaults, ...Object.fromEntries(decoded) } as Settings
}

// Partial settings update from the renderer
export const SettingsPatch = Schema.Record(Schema.String, Schema.Json)
