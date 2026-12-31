"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";

import { NoteEditorToolbar } from "@/components/notes/NoteEditorToolbar";
import {
  useAutosave,
  type AutosaveValues,
} from "@/components/notes/use-autosave";
import type { FullNote } from "@/components/notes/use-note";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { updateNote } from "@/lib/notes/actions";
import { BODY_MAX, TITLE_MAX, hasContent } from "@/lib/notes/validation";
import type { ActionResult } from "@/lib/shared/result";

// What the status says when a save does not go through. The server's own
// message is never shown: it can be raw validation text.
const BLANK_NOTE = "A note needs a title or text.";
const NOT_FOUND = "This note could not be saved. It was deleted elsewhere.";
const SAVE_FAILED = "Couldn't save your changes.";

type Props = {
  note: FullNote;
  // Hands the frame this form's flush, so the frame can hold a close until the
  // last edit is kept. Returns the way to take it back.
  registerFlush: (flush: () => Promise<boolean>) => () => void;
  // Asks the frame to fetch the Note again, which mounts a fresh form. It is
  // the way out of a conflict, and it discards what was typed since.
  onReload: () => void;
};

// The two fields, their autosave and the toolbar. It mounts only once the whole
// Note has loaded, because useAutosave takes its "last saved" text from what it
// mounts with: mounting on less could let a later save overwrite the real body.
// It never reads the Note's state, so Active and Archived Notes edit the same.
export function NoteEditorForm({ note, registerFlush, onReload }: Props) {
  const [title, setTitle] = useState(note.title);
  const [body, setBody] = useState(note.body);
  // The Note was fetched once, so the pin the server accepted is kept here. A
  // reload after a conflict mounts a fresh form, which starts from the fresh one.
  const [pinned, setPinned] = useState(note.pinned);
  const [errorMessage, setErrorMessage] = useState(SAVE_FAILED);
  const titleField = useRef<HTMLInputElement>(null);
  const bodyField = useRef<HTMLTextAreaElement>(null);

  // Each save carries the version the last save returned, never the one the
  // Note opened with, and never one taken from the grid behind.
  const version = useRef(note.version);

  const save = useCallback(
    async (values: AutosaveValues): Promise<ActionResult<unknown>> => {
      if (!hasContent(values)) {
        setErrorMessage(BLANK_NOTE);
        return {
          ok: false,
          error: { kind: "validation", message: BLANK_NOTE },
        };
      }

      try {
        const result = await updateNote({
          id: note.id,
          ...values,
          version: version.current,
        });
        if (result.ok) {
          version.current = result.data.version;
        } else {
          setErrorMessage(
            result.error.kind === "not_found" ? NOT_FOUND : SAVE_FAILED,
          );
        }
        return result;
      } catch (error) {
        setErrorMessage(SAVE_FAILED);
        throw error;
      }
    },
    [note.id],
  );

  const { status, flush } = useAutosave({ values: { title, body }, save });

  useEffect(() => registerFlush(flush), [registerFlush, flush]);

  // Focus starts on the dialog's Close button while the Note loads. Moving it to
  // the title is only right if the Owner has not already moved it. After Reload
  // the form is replaced while focus was on its own Reload button, and the dialog
  // catches that focus on its own box: that is nowhere the Owner chose either.
  // Both boxes are found by the data-slot names set in components/ui/dialog.tsx,
  // and the E2E test "Reload shows the other tab's version" fails if they drift.
  useEffect(() => {
    const active = document.activeElement;
    const nowhere = !active || active === document.body;
    if (
      nowhere ||
      active.closest("[data-slot='dialog-close']") ||
      active.matches("[data-slot='dialog-content']")
    ) {
      const field = titleField.current;
      field?.focus();
      field?.setSelectionRange(field.value.length, field.value.length);
    }
  }, []);

  // Enter in the title moves to the body (ui-spec section 18). preventDefault
  // keeps the Enter from also typing a newline into the field that took focus.
  // Enter also confirms an IME candidate: that is not a move. Safari ends the
  // composition before this keydown, so isComposing is already false there;
  // keyCode 229 still marks it.
  function handleTitleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter") return;
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    bodyField.current?.focus();
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto">
        <Label htmlFor="note-editor-title" className="sr-only">
          Title
        </Label>
        <Input
          ref={titleField}
          id="note-editor-title"
          placeholder="Title"
          maxLength={TITLE_MAX}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          onKeyDown={handleTitleKeyDown}
          onBlur={() => void flush()}
          className="h-auto border-0 py-4 pr-12 pl-4 text-base font-medium shadow-none focus-visible:ring-0"
        />
        <Label htmlFor="note-editor-body" className="sr-only">
          Note
        </Label>
        <Textarea
          ref={bodyField}
          id="note-editor-body"
          placeholder="Take a note..."
          maxLength={BODY_MAX}
          value={body}
          onChange={(event) => setBody(event.target.value)}
          onBlur={() => void flush()}
          className="min-h-40 resize-none border-0 px-4 shadow-none focus-visible:ring-0"
        />
      </div>
      <NoteEditorToolbar
        noteId={note.id}
        pinned={pinned}
        onPinned={setPinned}
        status={status}
        errorMessage={errorMessage}
        onRetry={() => void flush()}
        onReload={onReload}
      />
    </div>
  );
}

// Stands in for the form while the Note loads. It has the form's three rows with
// the same padding and text size, so a short Note's dialog keeps its size and
// place when the form takes over (a long Note can only grow, since its length is
// not known until it arrives). Keep it in step with NoteEditorForm: the E2E
// test "keeps its size and place from loading to loaded" fails when it drifts.
// It fades in only after 150 ms, so a fast load shows no flash.
export function NoteEditorSkeleton() {
  return (
    <div
      aria-busy="true"
      className="flex min-h-0 flex-1 animate-in flex-col duration-200 fill-mode-backwards fade-in delay-150"
    >
      <div className="min-h-0 flex-1">
        {/* The title row: the title field's padding and text size. h-lh is one
            line of that text, whatever size it is at this screen width. */}
        <div className="py-4 pr-12 pl-4 text-base md:text-sm">
          <div className="h-lh w-1/2 rounded bg-muted motion-safe:animate-pulse" />
        </div>
        {/* The body row: the body field's minimum height. */}
        <div className="min-h-40 px-4 py-2">
          <div className="h-24 rounded bg-muted motion-safe:animate-pulse" />
        </div>
      </div>
      {/* The toolbar row: its padding and its reserved status height. */}
      <div className="border-t px-3 py-2">
        <div className="min-h-10" />
      </div>
    </div>
  );
}
