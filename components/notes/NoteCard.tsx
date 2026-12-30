import { NoteCardLink } from "@/components/notes/NoteCardLink";
import { PinButton } from "@/components/notes/PinButton";
import type { NoteCardData } from "@/lib/notes/card";
import { cn } from "@/lib/utils";

// Stays a server component: only the link covering it and the pin button are
// client code. The link opens the editor dialog; 09 renders color, and the card
// toolbar arrives with the actions it holds, above the link.
export function NoteCard({ note }: { note: NoteCardData }) {
  return (
    // gap, not space-y: space-y puts a bottom margin on every child but the last,
    // and the link, laid over the card with `absolute inset-0`, is the first
    // child. That margin shrank the link by 8px, so its focus ring stopped short
    // of the card's edge. An absolutely positioned child takes no part in gap.
    <article className="relative flex flex-col gap-2 rounded-lg border bg-card p-4 text-card-foreground transition-shadow hover:shadow-sm">
      <NoteCardLink
        id={note.id}
        label={note.title.trim() || note.preview.trim()}
      />
      {/* A sibling of the link, above it (z-10), so the two interactive
          elements are never nested. Always visible: pin state must be glanceable
          (ui-spec section 8). */}
      <PinButton
        id={note.id}
        pinned={note.pinned}
        restoreFocus
        className="absolute top-2.5 right-2 z-10 size-8"
      />
      {/* top-2.5 puts the icon on the middle of the first text line (10px + half
          the 32px button = 26px, as the text is 16px of padding + half its 20px
          line), and right-2 puts the icon's edge on the card's 16px padding.
          pr-6 keeps the first line clear of the button, which reaches 40px in
          from the card's edge. */}
      {note.title.trim() && (
        <h2 className="pr-6 text-sm font-medium wrap-break-word">
          {note.title}
        </h2>
      )}
      {note.preview.trim() && (
        <p
          className={cn(
            "line-clamp-10 text-sm wrap-break-word whitespace-pre-line",
            !note.title.trim() && "pr-6",
          )}
        >
          {note.preview}
        </p>
      )}
    </article>
  );
}
