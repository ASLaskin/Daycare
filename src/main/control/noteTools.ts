// MCP tools masters and workers use to share notes.

import { Schema } from "effect"
import { NOTE_LIMIT, NoteScope } from "../../shared/notes.ts"

const desc = (description: string) => ({ description })

export const PostNote = Schema.Struct({
  text: Schema.String.annotate(
    desc(`One finding others can act on, under ${NOTE_LIMIT} characters, e.g. "Auth guard lives in src/auth/guard.ts; tests need DB_URL"`),
  ),
  scope: Schema.optionalKey(
    NoteScope.annotate(
      desc("mission (default): useful to this master and its workers now. project: stays true for this folder in future missions"),
    ),
  ),
})

export const ReadNotes = Schema.Struct({
  all: Schema.optionalKey(Schema.Boolean.annotate(desc("Every note in your mission and project, not just new ones"))),
})

export const NoteTools = {
  post_note: {
    input: PostNote,
    description:
      "Share a finding with the other agents on this mission: where something lives, a convention, a gotcha, a decision. Post facts others would otherwise rediscover, not progress updates.",
  },
  read_notes: {
    input: ReadNotes,
    description: "Read notes other agents and the user left for this mission and project that you have not seen yet.",
  },
} as const

export type NoteToolName = keyof typeof NoteTools
export type NoteToolInput<N extends NoteToolName> = (typeof NoteTools)[N]["input"]["Type"]

export const isNoteToolName = (name: string): name is NoteToolName => Object.hasOwn(NoteTools, name)
