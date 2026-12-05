// One note: who wrote it, when, its text, and what the user can do with it.

import type { Note } from "../../shared/notes.ts"
import { api } from "../api.ts"
import { el, setText } from "../dom.ts"
import { keyedRows, type Row } from "../keyed.ts"
import { toast } from "../toast.ts"

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

export const age = (at: number, now = Date.now()) => {
  const ms = Math.max(now - at, 0)
  if (ms < MINUTE) {
    return "just now"
  }
  if (ms < HOUR) {
    return `${Math.floor(ms / MINUTE)}m ago`
  }
  if (ms < DAY) {
    return `${Math.floor(ms / HOUR)}h ago`
  }
  return `${Math.floor(ms / DAY)}d ago`
}

// Runs a note action, reporting failure as a toast
const act = (work: () => Promise<void>) => () => {
  work().catch((e: Error) => toast(e.message))
}

const button = (label: string, cls: string, title: string, action: () => void) => {
  const b = el("button", cls, label)
  b.type = "button"
  b.title = title
  b.onclick = action
  return b
}

const noteRow = (first: Note): Row<Note> => {
  let note = first
  const row = el("div", "note-card")
  const head = el("div", "note-head")
  const author = el("span", "note-author")
  const when = el("span", "note-when")
  head.append(author, when)
  const text = el("div", "note-text")
  const actions = el("div", "note-actions")
  const keep = button("Keep for project", "note-btn", "Show this to future chats in this folder", act(() => api.promoteNote(note.id)))
  const remove = button("Delete", "note-btn danger", "Remove this note for every agent", act(() => api.removeNote(note.id)))
  actions.append(keep, remove)
  row.append(head, text, actions)
  const update = (next: Note) => {
    note = next
    setText(author, note.authorName)
    setText(when, age(note.createdAt))
    when.title = new Date(note.createdAt).toLocaleString()
    setText(text, note.text)
    keep.hidden = note.scope !== "mission"
  }
  return { node: row, update }
}

// One per list, since rows are dropped when absent from a render
export const makeNoteRows = () => keyedRows((n: Note) => String(n.id), noteRow)
