// Commands to and updates from one running provider.

import type { ChatEvent } from "../shared/chat.ts"
import type { NativeId } from "../shared/coordinator.ts"
import type { EffortLevel } from "../shared/efforts.ts"
import type { RequestId } from "../shared/ids.ts"
import type { ChatImage } from "../shared/images.ts"
import type { Json } from "../shared/json.ts"

export type ProviderUpdate =
  | { readonly type: "event"; readonly event: ChatEvent }
  // Native id; stored before update returns
  | { readonly type: "native"; readonly nativeId: NativeId }
  // Provider confirmed the saved native id
  | { readonly type: "created" }
  | { readonly type: "approval"; readonly request: RequestId; readonly choices: ReadonlyArray<string>; readonly event: ChatEvent }
  | { readonly type: "approval-gone"; readonly request: RequestId }
  | { readonly type: "error"; readonly message: string }
  | { readonly type: "exited" }

// Settings a provider reads at launch
export interface LaunchOptions {
  readonly codeMode: boolean
  // Unseen notes as model context, marked seen; null when none
  readonly unreadNotes: () => string | null
}

export const DEFAULT_LAUNCH: LaunchOptions = { codeMode: false, unreadNotes: () => null }

export interface Answer {
  readonly choice: string
  readonly message?: string
  readonly updatedInput?: Json
}

export interface ProviderHandle {
  // Resolves when taken; rejects when refused; images ride inline
  readonly input: (text: string, images?: ReadonlyArray<ChatImage>) => Promise<void>
  readonly interrupt: () => void
  // Switches the model mid-session; Claude only
  readonly setModel?: (model: string) => Promise<void>
  // Switches the effort level mid-session; Claude only
  readonly setEffort?: (effort: EffortLevel) => Promise<void>
  // False unless pending and the choice was offered
  readonly answer: (request: RequestId, answer: Answer) => boolean
  // Resolves once the provider and its process group are gone
  readonly close: () => Promise<void>
}

// Input that definitely did not reach the provider
export class Refused extends Error {}
