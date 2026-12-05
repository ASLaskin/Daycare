// Notes for the active chat, refetched when the coordinator reports a change.

import type { NotesListing, NotesQuery } from "../../shared/notes.ts"
import type { SessionView } from "../../shared/session.ts"
import { api } from "../api.ts"
import { getActiveMaster } from "../focus.ts"
import { panes } from "../state.ts"
import { onFocusChanged, onSessionsChanged } from "../store.ts"

const EMPTY: NotesListing = { mission: [], project: [] }

export const notesState = {
  master: null as SessionView | null,
  listing: EMPTY,
  error: null as string | null,
}

const listeners = new Set<() => void>()

export const onNotesChanged = (listener: () => void) => {
  listeners.add(listener)
}

const fire = () => listeners.forEach((l) => l())

export const notesQuery = (): NotesQuery => ({ mission: notesState.master?.id ?? null, project: notesState.master?.cwd ?? null })

// Latest fetch wins
let fetching = 0

const refetch = async () => {
  const mine = ++fetching
  const query = notesQuery()
  if (!query.mission) {
    notesState.listing = EMPTY
    fire()
    return
  }
  try {
    const listing = await api.listNotes(query)
    if (mine !== fetching) {
      return
    }
    notesState.listing = listing
    notesState.error = null
  } catch (e) {
    if (mine !== fetching) {
      return
    }
    notesState.error = e instanceof Error ? e.message : String(e)
  }
  fire()
}

// Follows the active master, refetching when it or its folder changes
const follow = () => {
  const id = getActiveMaster()
  const master = id ? (panes.get(id)?.info ?? null) : null
  const moved = master?.id !== notesState.master?.id || master?.cwd !== notesState.master?.cwd
  notesState.master = master
  if (moved) {
    void refetch()
    return
  }
  fire()
}

onFocusChanged(follow)
onSessionsChanged(follow)
api.onNotes((changed) => {
  const query = notesQuery()
  const mine = (changed.mission !== null && changed.mission === query.mission) || (changed.project !== null && changed.project === query.project)
  if (mine) {
    void refetch()
  }
})
