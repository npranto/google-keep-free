"use client";

import { useSearchParams } from "next/navigation";
import type { MouseEvent } from "react";

import { noteHref, openNote } from "@/lib/notes/note-url";

const NOTE_ID_ATTRIBUTE = "data-note-link";

// Puts focus back on a card's link, found by Note id. Browsers do not all focus
// a link when it is clicked (Safari and Firefox on macOS), and the card may have
// moved in the grid since, so focus is never taken on trust.
export function focusNoteLink(id: string): void {
  document
    .querySelector<HTMLElement>(`[${NOTE_ID_ATTRIBUTE}="${CSS.escape(id)}"]`)
    ?.focus();
}

// A plain click opens the dialog in place. A modified click (a new tab, a new
// window, a download) and any other button are the browser's: the href is a
// real address that loads the page with the dialog open.
function isPlainClick(event: MouseEvent) {
  return (
    event.button === 0 &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    !event.altKey
  );
}

// Covers its card, which must be `relative`, and is the card's one way to open
// the Note. Buttons the card gets later sit above it as siblings (`relative
// z-10`), so interactive elements are never nested. The href keeps the current
// `view` and `label`.
export function NoteCardLink({ id, label }: { id: string; label: string }) {
  const search = useSearchParams().toString();

  return (
    <a
      href={noteHref(search, id)}
      aria-label={label}
      {...{ [NOTE_ID_ATTRIBUTE]: id }}
      className="absolute inset-0 rounded-lg outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
      onClick={(event) => {
        if (event.defaultPrevented || !isPlainClick(event)) return;
        event.preventDefault();
        openNote(id);
      }}
    />
  );
}
