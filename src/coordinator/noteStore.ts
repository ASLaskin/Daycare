// Note rows and each session's read position in the coordinator's database.

import type { Database } from "bun:sqlite"
import { Result, Schema } from "effect"
import type { DirPath, SessionId } from "../shared/ids.ts"
import { Note, type NoteId, type NoteScope } from "../shared/notes.ts"

export const NOTES_MIGRATION = `CREATE TABLE notes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    scope TEXT NOT NULL,
    mission_id TEXT,
    project TEXT,
    author_id TEXT,
    author_name TEXT NOT NULL,
    body TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX notes_mission ON notes(mission_id);
  CREATE INDEX notes_project ON notes(project);
  ALTER TABLE sessions ADD COLUMN notes_seen INTEGER NOT NULL DEFAULT 0;`

const COLUMNS = "id, scope, mission_id, project, author_id, author_name, body, created_at"

interface Row {
  readonly id: number
  readonly scope: string
  readonly mission_id: string | null
  readonly project: string | null
  readonly author_id: string | null
  readonly author_name: string
  readonly body: string
  readonly created_at: number
}

const decodeNote = Schema.decodeUnknownResult(Note)

// Rows that fail to decode are skipped
const decode = (rows: ReadonlyArray<Row>): ReadonlyArray<Note> =>
  rows.flatMap((r) => {
    const result = decodeNote({
      id: r.id,
      scope: r.scope,
      mission: r.mission_id,
      project: r.project,
      author: r.author_id,
      authorName: r.author_name,
      text: r.body,
      createdAt: r.created_at,
    })
    return Result.isSuccess(result) ? [result.success] : []
  })

export interface NoteDraft {
  readonly scope: NoteScope
  readonly mission: SessionId | null
  readonly project: DirPath | null
  readonly author: SessionId | null
  readonly authorName: string
  readonly text: string
}

export const insertNote = (db: Database, draft: NoteDraft): Note => {
  const row = db
    .query<Row, Record<string, string | number | null>>(
      `INSERT INTO notes (scope, mission_id, project, author_id, author_name, body, created_at)
       VALUES ($scope, $mission, $project, $author, $authorName, $text, $createdAt) RETURNING ${COLUMNS}`,
    )
    .get({ ...draft, createdAt: Date.now() })
  const [note] = row ? decode([row]) : []
  if (!note) {
    throw new Error("the note was not saved")
  }
  return note
}

export const getNote = (db: Database, id: NoteId): Note | null => {
  const row = db.query<Row, { id: number }>(`SELECT ${COLUMNS} FROM notes WHERE id = $id`).get({ id })
  return row ? (decode([row])[0] ?? null) : null
}

export const missionNotes = (db: Database, mission: SessionId): ReadonlyArray<Note> =>
  decode(db.query<Row, { mission: string }>(`SELECT ${COLUMNS} FROM notes WHERE scope = 'mission' AND mission_id = $mission ORDER BY id`).all({ mission }))

export const projectNotes = (db: Database, project: DirPath): ReadonlyArray<Note> =>
  decode(db.query<Row, { project: string }>(`SELECT ${COLUMNS} FROM notes WHERE scope = 'project' AND project = $project ORDER BY id`).all({ project }))

export interface Reader {
  readonly session: SessionId
  readonly mission: SessionId
  readonly project: DirPath
}

// Others' notes in the reader's mission or project, oldest first
export const notesFor = (db: Database, reader: Reader, after: number): ReadonlyArray<Note> =>
  decode(
    db
      .query<Row, Record<string, string | number>>(
        `SELECT ${COLUMNS} FROM notes
         WHERE id > $after AND (author_id IS NULL OR author_id != $session)
           AND ((scope = 'mission' AND mission_id = $mission) OR (scope = 'project' AND project = $project))
         ORDER BY id`,
      )
      .all({ ...reader, after }),
  )

export const notesSeen = (db: Database, session: SessionId): number =>
  db.query<{ notes_seen: number }, { session: string }>("SELECT notes_seen FROM sessions WHERE id = $session").get({ session })?.notes_seen ?? 0

// Never moves backwards
export const markSeen = (db: Database, session: SessionId, upto: number) => {
  db.query("UPDATE sessions SET notes_seen = MAX(notes_seen, $upto) WHERE id = $session").run({ session, upto })
}

export const deleteNote = (db: Database, id: NoteId) => {
  db.query("DELETE FROM notes WHERE id = $id").run({ id })
}

// Moves a mission note into its project
export const promoteNote = (db: Database, id: NoteId, project: DirPath) => {
  db.query("UPDATE notes SET scope = 'project', mission_id = NULL, project = $project WHERE id = $id").run({ id, project })
}

export const deleteMissionNotes = (db: Database, mission: SessionId) => {
  db.query("DELETE FROM notes WHERE scope = 'mission' AND mission_id = $mission").run({ mission })
}
