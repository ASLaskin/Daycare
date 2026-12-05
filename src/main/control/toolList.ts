// MCP tools each role sees: masters orchestrate and share notes, workers share notes.

import { Schema } from "effect"
import type { SessionRole } from "../../shared/session.ts"
import { NoteTools } from "./noteTools.ts"
import { Tools } from "./tools.ts"

const TOOLSETS = {
  master: { ...Tools, ...NoteTools },
  worker: NoteTools,
} as const

export const toolNames = (role: SessionRole): ReadonlyArray<string> => Object.keys(TOOLSETS[role])

// Listing with object input schemas
export const toolList = (role: SessionRole) =>
  Object.entries(TOOLSETS[role]).map(([name, tool]) => ({
    name,
    description: tool.description,
    inputSchema: { properties: {}, ...Schema.toJsonSchemaDocument(tool.input).schema, type: "object" },
  }))
