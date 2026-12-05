// Notes the active chat's agents share, for this mission and its folder.

import type { Note } from "../../shared/notes.ts"
import { baseName, el, setText } from "../dom.ts"
import { syncChildren } from "../keyed.ts"
import { makeNoteRows } from "./card.ts"
import { noteComposer } from "./composer.ts"
import { notesState, onNotesChanged } from "./store.ts"

interface Section {
  readonly root: HTMLElement
  readonly title: HTMLElement
  readonly list: HTMLElement
  readonly rows: ReturnType<typeof makeNoteRows>
}

interface NotesPageEls {
  readonly session: HTMLElement
  readonly body: HTMLElement
  readonly mission: Section
  readonly project: Section
  readonly compose: HTMLElement
}

let els: NotesPageEls | null = null

const section = (hint: string): Section => {
  const root = el("section", "note-section")
  const title = el("div", "note-title")
  const list = el("div", "note-list")
  list.dataset["empty"] = hint
  root.append(title, list)
  return { root, title, list, rows: makeNoteRows() }
}

const newestFirst = (notes: ReadonlyArray<Note>) => [...notes].sort((a, b) => b.id - a.id)

const fill = (s: Section, title: string, notes: ReadonlyArray<Note>) => {
  setText(s.title, notes.length ? `${title} ${notes.length}` : title)
  const empty = el("div", "sr-empty", s.list.dataset["empty"] ?? "")
  syncChildren(s.list, notes.length ? s.rows(newestFirst(notes)) : [empty])
}

const render = () => {
  if (!els) {
    return
  }
  const { master, listing, error } = notesState
  els.session.classList.toggle("quiet", !master)
  if (!master) {
    els.session.replaceChildren(el("span", "sr-session-name", "Open a chat"))
    syncChildren(els.body, [el("div", "sr-empty", "Open a chat to see the notes its agents share.")])
    return
  }
  els.session.replaceChildren(el("span", "sr-session-label", "Shared by this chat's agents"), el("span", "sr-session-name", master.name || "Session"))
  fill(els.mission, "This chat", listing.mission)
  fill(els.project, `Folder ${baseName(master.cwd)}`, listing.project)
  els.project.title.title = master.cwd
  syncChildren(els.body, [...(error ? [el("div", "sr-empty", error)] : []), els.mission.root, els.project.root, els.compose])
}

// Mission and project notes, with a box to add one
export const mountNotesPage = (host: HTMLElement) => {
  const head = el("div", "sr-head")
  const session = el("div", "sr-session")
  head.append(session)
  const body = el("div", "note-body")
  host.append(head, body)
  els = {
    session,
    body,
    mission: section("Agents post what they find here so other workers skip rediscovering it."),
    project: section("Notes kept for every future chat in this folder."),
    compose: noteComposer(),
  }
  render()
}

onNotesChanged(render)
