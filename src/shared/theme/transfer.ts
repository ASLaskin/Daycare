// Themes as JSON text for copy and paste.

import { Option, Schema } from "effect"
import type { Palette } from "./palette.ts"
import { LenientPalette } from "./themes.ts"

export const SharedTheme = Schema.Struct({ name: Schema.String, palette: LenientPalette })
export type SharedTheme = typeof SharedTheme.Type

const decode = Schema.decodeUnknownOption(Schema.fromJsonString(SharedTheme))

export const exportTheme = (name: string, palette: Palette) => JSON.stringify({ name, palette }, null, 2)

// Shared theme from pasted text, none when it is not one
export const importTheme = (text: string): Option.Option<SharedTheme> => decode(text.trim())
