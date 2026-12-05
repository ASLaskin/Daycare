// Notes shared by a mission's agents, its user, and later missions in the same folder.

import type { Database } from "bun:sqlite"
import { Result, Schema } from "effect"
import type { StoredSession } from "../shared/coordinator.ts"
import type { DirPath, SessionId } from "../shared/ids.ts"
import type { Json } from "../shared/json.ts"
import { NOTE_LIMIT, type NewNote, type Note, type NoteId, type NotesListing, type NotesQuery } from "../shared/notes.ts"
import { isNoteToolName, type NoteToolInput, NoteTools } from "../main/control/noteTools.ts"
import * as notes from "./noteStore.ts"

// Most notes pushed into one tool result
export const PUSH_LIMIT = 20

export interface NotesCore {
  readonly session: (id: SessionId) => StoredSession
  // A mission or project's notes changed
  readonly changed: (mission: SessionId | null, project: DirPath | null) => void
}

// Master owning the session's mission
export const missionOf = (s: StoredSession): SessionId => (s.role === "worker" && s.parentId ? s.parentId : s.id)

const reader = (s: StoredSession): notes.Reader => ({ session: s.id, mission: missionOf(s), project: s.cwd })

// What an agent sees of a note
const brief = (n: Note) => ({ id: n.id, scope: n.scope, from: n.authorName, text: n.text })

const line = (n: Note) => `- [${n.scope}] ${n.authorName}: ${n.text}`

const cleanText = (raw: string) => {
  const text = raw.trim()
  if (!text) {
    throw new Error("a note needs text")
  }
  if (text.length > NOTE_LIMIT) {
    throw new Error(`notes are limited to ${NOTE_LIMIT} characters; split it or point to a file`)
  }
  return text
}

export const makeNotes = (db: Database, core: NotesCore) => {
  const announce = (n: Note) => core.changed(n.mission, n.project)

  // Unread notes, then marks them seen
  const take = (s: StoredSession, all: boolean) => {
    const found = notes.notesFor(db, reader(s), all ? 0 : notes.notesSeen(db, s.id))
    const last = found.at(-1)
    if (last) {
      notes.markSeen(db, s.id, last.id)
    }
    return found
  }

  const post = (s: StoredSession, input: NoteToolInput<"post_note">) => {
    const scope = input.scope ?? "mission"
    const note = notes.insertNote(db, {
      scope,
      mission: scope === "mission" ? missionOf(s) : null,
      project: scope === "project" ? s.cwd : null,
      author: s.id,
      authorName: s.name,
      text: cleanText(input.text),
    })
    announce(note)
    return { posted: note.id, scope }
  }

  // MCP tool call from a master or worker
  const run = (id: SessionId, name: string, raw: Json): Json => {
    const s = core.session(id)
    if (!s.masterMode && s.role !== "worker") {
      throw new Error("only masters and workers share notes")
    }
    if (!isNoteToolName(name)) {
      throw new Error(`unknown tool ${name}`)
    }
    const decoded = Schema.decodeUnknownResult(NoteTools[name].input)(raw)
    if (Result.isFailure(decoded)) {
      throw new Error(`bad arguments for ${name}: ${decoded.failure.message}`)
    }
    switch (name) {
      case "post_note":
        return post(s, decoded.success as NoteToolInput<"post_note">)
      case "read_notes": {
        const found = take(s, (decoded.success as NoteToolInput<"read_notes">).all === true)
        return { notes: found.map(brief) }
      }
    }
  }

  // Context to attach after a tool call, or null when nothing is new
  const unread = (id: SessionId): string | null => {
    const found = take(core.session(id), false)
    if (!found.length) {
      return null
    }
    const shown = found.slice(-PUSH_LIMIT)
    const skipped = found.length - shown.length
    return [
      "New Daycare notes from your mission and project:",
      ...shown.map(line),
      ...(skipped ? [`(${skipped} older notes not shown; call read_notes with all: true)`] : []),
    ].join("\n")
  }

  const list = (query: NotesQuery): NotesListing => ({
    mission: query.mission ? notes.missionNotes(db, query.mission) : [],
    project: query.project ? notes.projectNotes(db, query.project) : [],
  })

  // Written by the user from the rail
  const add = (draft: NewNote): Note => {
    if (draft.scope === "mission" && !draft.mission) {
      throw new Error("a mission note needs a mission")
    }
    if (draft.scope === "project" && !draft.project) {
      throw new Error("a project note needs a project")
    }
    const note = notes.insertNote(db, {
      scope: draft.scope,
      mission: draft.scope === "mission" ? draft.mission : null,
      project: draft.scope === "project" ? draft.project : null,
      author: null,
      authorName: "You",
      text: cleanText(draft.text),
    })
    announce(note)
    return note
  }

  const existing = (id: NoteId) => {
    const note = notes.getNote(db, id)
    if (!note) {
      throw new Error(`no note ${id}`)
    }
    return note
  }

  const remove = (id: NoteId) => {
    const note = existing(id)
    notes.deleteNote(db, id)
    announce(note)
  }

  // Keeps a mission note for the master's folder
  const promote = (id: NoteId) => {
    const note = existing(id)
    if (note.scope !== "mission" || !note.mission) {
      throw new Error("only mission notes are promoted")
    }
    const project = core.session(note.mission).cwd
    notes.promoteNote(db, id, project)
    core.changed(note.mission, project)
  }

  return { run, unread, list, add, remove, promote }
}

export type Notes = ReturnType<typeof makeNotes>
