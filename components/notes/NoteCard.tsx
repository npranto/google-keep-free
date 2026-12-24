import { NoteCardLink } from "@/components/notes/NoteCardLink";
import type { NoteCardData } from "@/lib/notes/card";

// Stays a server component: only the link covering it is client code. The link
// opens the editor dialog; 05 and 09 render pinned and color, and the card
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
      {note.title.trim() && (
        <h2 className="text-sm font-medium wrap-break-word">{note.title}</h2>
      )}
      {note.preview.trim() && (
        <p className="line-clamp-10 text-sm wrap-break-word whitespace-pre-line">
          {note.preview}
        </p>
      )}
    </article>
  );
}
