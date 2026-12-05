// Box for the user to leave a note for the active chat's agents.

import { NOTE_LIMIT, type NoteScope } from "../../shared/notes.ts"
import { api } from "../api.ts"
import { el } from "../dom.ts"
import { toast } from "../toast.ts"
import { notesQuery } from "./store.ts"

const scopeOption = (value: NoteScope, label: string) => {
  const option = el("option", null, label)
  option.value = value
  return option
}

export const noteComposer = () => {
  const root = el("form", "note-compose")
  const input = el("textarea", "note-input")
  input.rows = 3
  input.maxLength = NOTE_LIMIT
  input.placeholder = "Leave a note for this chat's agents"
  const row = el("div", "note-compose-row")
  const scope = el("select", "note-scope")
  scope.title = "Who reads this note"
  scope.append(scopeOption("mission", "This chat"), scopeOption("project", "This folder"))
  const add = el("button", "primary small", "Add note")
  add.type = "submit"
  row.append(scope, add)
  root.append(input, row)

  const submit = async () => {
    const text = input.value.trim()
    if (!text) {
      return
    }
    add.disabled = true
    try {
      await api.addNote({ ...notesQuery(), scope: scope.value === "project" ? "project" : "mission", text })
      input.value = ""
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e))
    } finally {
      add.disabled = false
    }
  }

  root.onsubmit = (e) => {
    e.preventDefault()
    void submit()
  }
  // Cmd or Ctrl Enter adds
  input.onkeydown = (e) => {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault()
      void submit()
    }
  }
  return root
}
