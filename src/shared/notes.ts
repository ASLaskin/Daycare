// Notes agents and the user share within a mission or a project.

import { Schema } from "effect"
import { DirPath, SessionId } from "./ids.ts"

// Row number; increases with every note
export const NoteId = Schema.Int.pipe(Schema.brand("NoteId"))
export type NoteId = typeof NoteId.Type
export const asNoteId = (n: number) => n as NoteId

// Mission: one master and its workers. Project: one folder, across missions
export const NoteScope = Schema.Literals(["mission", "project"])
export type NoteScope = typeof NoteScope.Type

export const Note = Schema.Struct({
  id: NoteId,
  scope: NoteScope,
  // Master owning a mission note; null for project notes
  mission: Schema.NullOr(SessionId),
  // Folder a project note belongs to; null for mission notes
  project: Schema.NullOr(DirPath),
  // Posting session; null when the user wrote it
  author: Schema.NullOr(SessionId),
  authorName: Schema.String,
  text: Schema.String,
  createdAt: Schema.Number,
})
export type Note = typeof Note.Type

// Notes one rail page shows
export const NotesQuery = Schema.Struct({ mission: Schema.NullOr(SessionId), project: Schema.NullOr(DirPath) })
export type NotesQuery = typeof NotesQuery.Type

export const NotesListing = Schema.Struct({ mission: Schema.Array(Note), project: Schema.Array(Note) })
export type NotesListing = typeof NotesListing.Type

// A note the user writes from the rail
export const NewNote = Schema.Struct({
  scope: NoteScope,
  mission: Schema.NullOr(SessionId),
  project: Schema.NullOr(DirPath),
  text: Schema.String,
})
export type NewNote = typeof NewNote.Type

// Longest note an agent or the user may post
export const NOTE_LIMIT = 2000
