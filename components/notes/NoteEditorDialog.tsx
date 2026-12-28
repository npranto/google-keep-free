"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, type ReactNode } from "react";

import { focusNoteLink } from "@/components/notes/NoteCardLink";
import {
  NoteEditorForm,
  NoteEditorSkeleton,
} from "@/components/notes/NoteEditorForm";
import { useNote } from "@/components/notes/use-note";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { closeNote, readNoteParam } from "@/lib/notes/note-url";

// The one place the Note dialog lives, mounted in the (app) layout above every
// view. It reads `?note=<id>` (ADR 0003), so a click, Back, Forward, a refresh
// and a pasted link all end up here. It sits above the grid, not inside it, so a
// grid that empties or re-sorts never unmounts it, and it never mounts per card.
// Needs a Suspense boundary above it, for useSearchParams.
export function NoteEditorDialog() {
  const id = readNoteParam(useSearchParams().toString());
  return id ? <OpenNote id={id} /> : null;
}

function OpenNote({ id }: { id: string }) {
  const router = useRouter();
  const { state, retry } = useNote(id);

  // A stale card, or a link to a deleted Note: the grid refreshes so the card
  // goes away, while the dialog says why there is nothing to edit.
  useEffect(() => {
    if (state.status === "not_found") router.refresh();
  }, [state.status, router]);

  // The way out of a conflict (the Note changed in another tab). Fetching the
  // Note again takes the form away and mounts a fresh one with the server's
  // text, dropping what was typed since. The grid behind is refreshed too, so
  // its card stops showing the old text.
  const reload = useCallback(() => {
    retry();
    router.refresh();
  }, [retry, router]);

  // The form hands over its flush once it has mounted. While the Note loads, or
  // when it could not load, there is nothing to flush and nothing to lose.
  const flushRef = useRef<(() => Promise<boolean>) | null>(null);
  const registerFlush = useCallback((flush: () => Promise<boolean>) => {
    flushRef.current = flush;
    return () => {
      flushRef.current = null;
    };
  }, []);

  // Escape, the Close button and a click on the overlay all come here. The
  // dialog closes once the last edit is kept. When the save fails it stays open
  // with the error showing and the text intact, and a close asked for meanwhile
  // is ignored, so one failure cannot queue up several. The browser's Back and
  // Forward cannot be held this way (ADR 0003).
  const closing = useRef(false);
  async function requestClose() {
    if (closing.current) return;
    closing.current = true;
    try {
      const kept = (await flushRef.current?.()) ?? true;
      // Back may have closed the dialog while the save was on its way.
      const stillOpen = readNoteParam(window.location.search) === id;
      if (kept && stillOpen) closeNote();
    } finally {
      closing.current = false;
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && void requestClose()}>
      <DialogContent
        // There is no description to point at, and Radix warns without this.
        aria-describedby={undefined}
        onCloseAutoFocus={(event) => {
          // Radix would return focus to a trigger. There is none: the card's
          // link opened this, and the grid may have re-sorted since.
          event.preventDefault();
          focusNoteLink(id);
        }}
      >
        <DialogTitle className="sr-only">Edit note</DialogTitle>
        {state.status === "loading" && <NoteEditorSkeleton />}
        {state.status === "ready" && (
          <NoteEditorForm
            key={state.note.id}
            note={state.note}
            registerFlush={registerFlush}
            onReload={reload}
          />
        )}
        {state.status === "not_found" && (
          <MessagePanel message="This note no longer exists." />
        )}
        {state.status === "error" && (
          <MessagePanel message="Couldn't load this note.">
            <Button variant="outline" size="sm" onClick={retry}>
              Retry
            </Button>
          </MessagePanel>
        )}
      </DialogContent>
    </Dialog>
  );
}

// Focus is on Close while the Note loads, so a screen reader would otherwise
// say nothing when this replaces the skeleton. The message is the alert; an
// action beside it (Retry) is not read out with it.
function MessagePanel({
  message,
  children,
}: {
  message: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-start gap-3 p-4 pt-12 text-sm">
      <p role="alert">{message}</p>
      {children}
    </div>
  );
}
