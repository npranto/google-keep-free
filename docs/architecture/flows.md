# Flows

Status: approved for MVP implementation. Component/module names refer to the
structure defined in [`system.md`](./system.md); table/column names refer to
[`data-model.md`](./data-model.md).

Format: `UI → server boundary → application/domain logic → database → response/revalidation → UI`

## Authenticate

```
UI: owner visits app, not signed in
→ (app)/layout.tsx server-side auth check (Clerk) fails
→ redirect to /sign-in (Clerk's <SignIn /> component, rendered in this app)
→ owner signs in / signs up via Clerk
→ Clerk redirects back with a verified session
→ (app)/layout.tsx auth check passes; getOwnerId() will resolve this session's userId
→ UI: notes grid renders
```

No local users table is created or touched at any point — Clerk owns the entire
identity lifecycle (ADR 0002). The Clerk `userId` becomes the `owner_id` used by
every subsequent query and mutation.

## Load notes (Active / Archived / Trashed / Label grid)

```
UI: owner navigates to "/" or "/?view=archive" or "/?view=trash" or "/?label=<id>"
→ app/(app)/page.tsx (Server Component) reads searchParams
→ lib/notes/queries.ts: getActiveNotes() / getArchivedNotes() / getTrashedNotes() / getNotesForLabel(id)
  → selectOwnedNotes([state/label condition]) - private Drizzle helper, no Owner argument:
    it calls getOwnerId() itself to resolve the owner from the session
→ database: SELECT ... WHERE owner_id = ? AND state = ? ORDER BY pinned DESC, updated_at DESC, id DESC
→ response: array of Note rows, mapped with toNoteCard() (lib/notes/card.ts) to the card shape
  { id, title, preview, color, pinned }: the preview is capped, so the full body and the
  Owner id never reach the grid (Server Component, no client fetch)
→ UI: <NoteGrid notes={...} /> renders (<EmptyState /> when the list is empty);
  loading.tsx shown during the navigation transition
```

## Create note

```
UI: owner clicks "New note", starts typing title/body
→ Client Component calls createNote() Server Action
→ lib/notes/actions.ts: createNote(input)
  → validation.ts: createNoteSchema.safeParse(input) - a rejected input returns a validation error here, before getOwnerId() and the database
  → getOwnerId()
  → database: INSERT INTO notes (owner_id, title, body, ...) VALUES (...) RETURNING id, version
→ revalidatePath("/")
→ response: ActionResult<{ id, version }> { ok: true, data: { id, version } }
→ UI: new note appears in the grid (optimistic insert via useOptimistic, confirmed on response)
```

## Open a note in the editor

```
UI: owner clicks a Note card in the grid
→ components/notes/NoteCardLink.tsx: a plain click calls openNote(id) in lib/notes/note-url.ts,
  which pushes ?note=<id> onto the current URL with history.pushState (no server navigation, so
  the grid does not re-render). A modified click, a refresh, a pasted link or a new tab loads the
  page with the dialog already open, over the same ?view= and ?label=
→ components/notes/NoteEditorDialog.tsx (mounted once in the (app) layout) reads ?note=<id>
  and the dialog frame opens at once, with a skeleton that fades in after 150 ms
→ components/notes/use-note.ts fetches GET /api/notes/<id>
  (a card carries only a 500-character preview and no version, so the editor reads the Note itself)
  → an id that is not a UUID is "not found" with no request, and the id is encoded into the path
  → a late answer for an earlier id is dropped, so one Note never shows under another's URL
→ app/api/notes/[id]/route.ts: GET(request, { params })
  → lib/notes/queries.ts: getOwnedNote(id)
    → getOwnerId()
    → an id that is not a uuid → undefined, with no query
    → database: SELECT * FROM notes WHERE owner_id=? AND id=?   (any state)
→ response: 200 { id, title, body, version }, or 404 { error: "not_found" } for a missing id,
  another Owner's Note and a malformed id alike; Cache-Control: private, no-store
→ UI: NoteEditorForm mounts only now, with the full text (useAutosave takes its "last saved"
  baseline from what it mounts with); focus moves from Close to the title unless the owner
  already moved it; the form keeps `version` for autosave
→ 404 → "This note no longer exists." with Close, and the grid refreshes so a stale card goes away
→ any other failure (network, 5xx, the signed-out HTML) → "Couldn't load this note." with Retry
```

## Close the note editor

```
UI: owner presses Escape, clicks Close, or clicks the overlay
→ NoteEditorDialog.requestClose(): awaits the form's flush() (registered by NoteEditorForm)
  → nothing unsaved, or the save is kept → closeNote()
  → the save fails → the dialog stays open with the error and the text intact; a close asked
    for while the wait is running is ignored
  → no form mounted yet (loading, not found, error) → closes at once
→ lib/notes/note-url.ts: closeNote()
  → this page session pushed the entry → history.back(), so Forward reopens the dialog
  → otherwise (refresh, pasted link, new tab) → history.replaceState strips only ?note=
→ focus returns to that card's link, found by Note id (the card may have re-sorted)
Browser Back and Forward are not held: a save that fails while Back is pressed is lost
without a message (ADR 0003).
```

## Autosave note (edit title/body)

```
UI: owner types in the open note editor
→ components/notes/use-autosave.ts: useAutosave({ values, save }) restarts a 1s timer on every change
  → debounced 1s; also flushed immediately on blur, editor close, visibilitychange
  → serialized: only one save runs at a time; an edit or flush that arrives meanwhile sets
    needsAnotherSave, and ONE more save sends the newest text when the running one ends
  → nothing is saved when the text equals what the server last accepted
→ flush() returns a promise: true when the newest text is kept (or nothing was unsaved, or the note
  changed elsewhere so nothing is held back), false when the save failed; it never rejects and waits
  for the one queued follow-up save
→ components/notes/NoteEditorForm.tsx: the save closure
  → both fields blank (hasContent in validation.ts, the server's own rule) → no request, status "error"
  → otherwise calls updateNote({ id, title, body, version }) Server Action, with the version from the
    previous save's result, never from the grid behind
→ lib/notes/actions.ts: updateNote(input)
  → validation.ts: updateNoteSchema.safeParse(input) - enforces 300/20,000 char caps server-side,
                   and a title or a body; a failure returns kind "validation" before anything else
  → getOwnerId()
  → database: UPDATE notes SET title=?, body=?, version=version+1, updated_at=now()
              WHERE id=? AND owner_id=? AND version=? AND state <> 'trashed'
              RETURNING id, version
  → zero rows returned → one follow-up SELECT id FROM notes WHERE id=? AND owner_id=?
                          AND state <> 'trashed' (the same "editable Note" predicate, from one helper)
    → a row → kind "conflict" (the Note is the Owner's and live, so only the version was stale)
    → no row → kind "not_found" (missing id, another Owner's Note, or a Trashed Note: all alike)
→ revalidatePath("/") (on success only)
→ response: ActionResult<{ id, version }>
  → ok: true → UI sets status "saved" and keeps the returned version for the next save
  → ok: false, kind: "conflict" → useAutosave latches status "conflict": the toolbar shows the
    non-blocking "changed elsewhere" message with a Reload button, and nothing more is sent (typing,
    blur, tab hidden, unmount; a queued follow-up save is dropped). Fields stay editable.
    → Reload: NoteEditorDialog calls useNote's retry and router.refresh() → the form is replaced by a
      fresh one with the server's text and version, so the latch is gone; local text is discarded
    → closing while conflicted: flush() answers true, the dialog closes at once, local text is discarded
  → ok: false, any other kind → status "error"; the closure picks one of three authored messages
    (see ui-spec section 16), so a raw server message never reaches the screen
→ UI: "Saving... / Saved" accessible live-region status updates throughout
```

## Pin / unpin

```
UI: owner clicks the pin icon on a note card (or the pin button in the editor toolbar)
→ useTransition wraps the call; useOptimistic immediately reflects the new pinned state
  on the icon only (the card itself does not move yet)
→ Client Component calls pinNote({ id, pinned }) Server Action, where `pinned` is the
  value the owner asked for, never "flip whatever is stored"
→ lib/notes/actions.ts: pinNote({ id, pinned })
  → Zod parse (id is a uuid, pinned is a boolean)
  → getOwnerId()
  → database: UPDATE notes SET pinned = ?, updated_at = now()
              WHERE id=? AND owner_id=? AND state='active' RETURNING id, pinned
    (state='active' guard: pinning is only valid on Active notes; no `version` check)
    (setting the value, not flipping it, makes a retry or a double-click harmless)
  → zero rows (missing, not yours, or not Active) → { ok: false, kind: "not_found" },
    one answer for all three, no follow-up read
→ revalidatePath("/")
→ response: ActionResult<{ id, pinned }>
  → ok: false, or the call throws → the transition ends, the optimistic value drops back
    to the server's props (no hand-written rollback); toast "Oops! I couldn't update note
    at the moment. Please try again." (the client's own text, never the server's)
→ UI: the page re-renders from the server: the note is at the front of its group
  (`updated_at` was bumped, so it sorts first within its group) and NoteGrid shows
  the PINNED header and a plain divider when at least one note is pinned
→ focus: put back on that note's pin button after the move (the button keeps one fixed label,
  "Pin note", and `aria-pressed` carries the state). The card is rebuilt in the other group,
  so the pressed button is gone: the click leaves the note id, and the new button takes
  focus, but only while focus is still on the page body (an owner who has tabbed on keeps
  theirs). Only the card's button does this (`restoreFocus`); the editor dialog's does not.
```

The grid stays a server component: the icon flips at once, the card moves when the server
replies. In the editor dialog the same action runs with local optimistic state; the grid behind
refreshes through the same `revalidatePath`. `GET /api/notes/[id]` returns `pinned` so the
button starts in the right state; it does not return `state` yet (ticket 06 adds it).

## Archive

```
UI: owner clicks "Archive" on a note card or from the open editor
→ Client Component calls archiveNote(noteId) Server Action
→ lib/notes/actions.ts: archiveNote(noteId)
  → getOwnerId()
  → fetch current state+version (small helper read)
  → lib/notes/state-machine.ts: transition(currentState, "archived")
    → validates active→archived or archived→archived is allowed; throws otherwise
    → returns { state: "archived", pinned: false }
  → database: UPDATE notes SET state='archived', pinned=false, updated_at=now()
              WHERE id=? AND owner_id=? RETURNING *
→ revalidatePath("/")
→ response: ActionResult<Note>
→ UI: note disappears from the current (Active) grid view (optimistic removal), appears in Archive view
```

## Trash

```
UI: owner clicks "Move to trash" on a note card, from the open editor, or from Archive view
→ Client Component calls trashNote(noteId) Server Action
→ lib/notes/actions.ts: trashNote(noteId)
  → getOwnerId()
  → fetch current state+version
  → lib/notes/state-machine.ts: transition(currentState, "trashed")
    → allows active→trashed and archived→trashed
  → database: UPDATE notes SET state='trashed', pinned=false, trashed_at=now(), updated_at=now()
              WHERE id=? AND owner_id=? RETURNING *
→ revalidatePath("/")
→ response: ActionResult<Note>
→ UI: note disappears from current view (optimistic removal), appears in Trash view (read-only card)
```

## Restore (from Archived or Trashed)

```
UI: owner clicks "Restore" on an Archived or Trashed note card
→ Client Component calls restoreNote(noteId) Server Action
→ lib/notes/actions.ts: restoreNote(noteId)
  → getOwnerId()
  → fetch current state+version
  → lib/notes/state-machine.ts: transition(currentState, "active")
    → allows archived→active and trashed→active; always lands on active
  → database: UPDATE notes SET state='active', trashed_at=NULL, updated_at=now()
              WHERE id=? AND owner_id=? RETURNING *
    (pinned left as-is per schema default false; no prior pin to preserve)
→ revalidatePath("/")
→ response: ActionResult<Note>
→ UI: note disappears from Archive/Trash view, appears in the Active grid
```

## Permanently delete

```
UI: owner clicks "Delete forever" on a Trashed note card (or "Empty trash")
→ Client Component calls permanentlyDeleteNote(noteId) Server Action
→ lib/notes/actions.ts: permanentlyDeleteNote(noteId)
  → getOwnerId()
  → database: DELETE FROM notes WHERE id=? AND owner_id=? AND state='trashed' RETURNING id
    (state='trashed' guard: only Trashed notes can be permanently deleted)
  → cascades: any note_labels rows for this note are removed automatically (on delete cascade)
→ revalidatePath("/")
→ response: ActionResult<{ id: string }>
→ UI: note removed from Trash view permanently, no restore possible
```

## Labels (create, rename, delete, assign)

```
Create (inline from note editor):
UI: owner types a new label name in the note editor's label picker
→ Client Component calls createLabel(name) Server Action
→ lib/labels/actions.ts: createLabel(name)
  → getOwnerId()
  → validation.ts: createLabelSchema.parse({ name })
  → database: INSERT INTO labels (owner_id, name) VALUES (?, ?) RETURNING *
    (unique index on (owner_id, lower(name)) rejects a case-insensitive duplicate)
→ revalidatePath("/")
→ UI: new label appears in sidebar and note editor's label list

Assign to note:
UI: owner selects a label for the open note
→ Client Component calls assignLabelToNote(noteId, labelId) Server Action
→ lib/labels/actions.ts: assignLabelToNote(noteId, labelId)
  → getOwnerId(); verifies both note and label belong to this owner
  → database: INSERT INTO note_labels (note_id, label_id) VALUES (?, ?)
    (composite PK prevents duplicate assignment)
→ revalidatePath("/")
→ UI: label chip appears on the note card

Rename (from sidebar "Edit labels" dialog):
UI: owner renames a label
→ Client Component calls renameLabel(labelId, newName) Server Action
→ lib/labels/actions.ts: renameLabel(labelId, newName)
  → getOwnerId(); validation
  → database: UPDATE labels SET name=? WHERE id=? AND owner_id=? RETURNING *
→ revalidatePath("/")
→ UI: every note showing this label reflects the new name (labels stored by id, not copied string)

Delete (from sidebar "Edit labels" dialog):
UI: owner deletes a label
→ Client Component calls deleteLabel(labelId) Server Action
→ lib/labels/actions.ts: deleteLabel(labelId)
  → getOwnerId()
  → database: DELETE FROM labels WHERE id=? AND owner_id=? RETURNING id
    (cascades: note_labels rows removed; notes table itself untouched - deleting a
    label only detaches it, per CONTEXT.md)
→ revalidatePath("/")
→ UI: label removed from sidebar; notes that had it lose the chip but are otherwise unaffected
```

## Search

```
UI: owner types in the search input (top bar)
→ components/notes/search-input.tsx: debounced 300ms onChange
→ Client Component calls searchNotes(query) Server Action
→ lib/search/actions.ts: searchNotes(query)
  → getOwnerId()
  → trims query; empty query short-circuits to no results (falls back to normal view)
  → database: SELECT ... WHERE owner_id=? AND state IN ('active','archived')
              AND (title ILIKE '%term%' OR body ILIKE '%term%')
              ORDER BY pinned DESC, updated_at DESC
    (Trashed notes excluded; label names not matched, per CONTEXT.md)
→ response: array of matching Note rows (client-fetched, not a Server Component render)
→ UI: results replace whatever grid is currently shown, using the same <NoteGrid> component;
  clearing the search input reverts to the current view/label filter
```
