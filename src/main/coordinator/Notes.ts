// Mission and project notes kept by the coordinator.

import { Context, Effect, Schema } from "effect"
import type { Command } from "../../shared/coordinator.ts"
import type { Json } from "../../shared/json.ts"
import { type NewNote, type NoteId, NotesListing, type NotesQuery } from "../../shared/notes.ts"

type Failure = { readonly message: string }

export interface NotesShape {
  readonly list: (query: NotesQuery) => Effect.Effect<NotesListing, Failure>
  readonly add: (note: NewNote) => Effect.Effect<void, Failure>
  readonly remove: (id: NoteId) => Effect.Effect<void, Failure>
  // Keeps a mission note for its master's folder
  readonly promote: (id: NoteId) => Effect.Effect<void, Failure>
}

export class Notes extends Context.Service<Notes, NotesShape>()("daycare/Notes") {}

const failure = (e: unknown): Failure => ({ message: e instanceof Error ? e.message : String(e) })

export const makeNotes = (request: (command: Command) => Promise<Json>): NotesShape => {
  const ask = (command: Command) => Effect.tryPromise({ try: () => request(command), catch: failure })
  const decodeListing = Schema.decodeUnknownEffect(NotesListing)
  return {
    list: (query) => ask({ method: "notes", ...query }).pipe(Effect.flatMap((r) => decodeListing(r).pipe(Effect.mapError(failure)))),
    add: (note) => ask({ method: "note-add", note }).pipe(Effect.asVoid),
    remove: (id) => ask({ method: "note-remove", note: id }).pipe(Effect.asVoid),
    promote: (id) => ask({ method: "note-promote", note: id }).pipe(Effect.asVoid),
  }
}
