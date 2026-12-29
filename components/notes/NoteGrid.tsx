import { useId } from "react";

import { NoteCard } from "@/components/notes/NoteCard";
import type { NoteCardData } from "@/lib/notes/card";

// `grouped` splits pinned Notes from the rest. It keeps the order it is given:
// the server already sorts pinned first, so each group stays in that order.
// With nothing pinned there is nothing to split, and the grid is one flat list.
export function NoteGrid({
  notes,
  grouped = false,
}: {
  notes: NoteCardData[];
  grouped?: boolean;
}) {
  const headingId = useId();
  const pinned = grouped ? notes.filter((note) => note.pinned) : [];

  if (pinned.length === 0) {
    return <Cards notes={notes} label="Notes" />;
  }

  const others = notes.filter((note) => !note.pinned);

  return (
    <>
      <h2
        id={headingId}
        className="px-4 pt-4 text-xs font-medium tracking-wide text-muted-foreground uppercase"
      >
        Pinned
      </h2>
      <Cards notes={pinned} labelledBy={headingId} />
      {others.length > 0 && (
        <>
          <hr className="mx-4 border-border" />
          {/* Keeps the name "Notes", so a lookup of the grid by name still
              finds exactly one list once some Notes are pinned. */}
          <Cards notes={others} label="Notes" />
        </>
      )}
    </>
  );
}

// Pure CSS masonry (ui-spec section 12): columns fill top to bottom, so the
// visual order is column-major, not row-major. Each group is its own columned
// list, so a short group never leaves a gap in the other's columns.
function Cards({
  notes,
  label,
  labelledBy,
}: {
  notes: NoteCardData[];
  label?: string;
  labelledBy?: string;
}) {
  return (
    <ul
      aria-label={label}
      aria-labelledby={labelledBy}
      className="columns-1 gap-4 p-4 md:columns-3 lg:columns-4"
    >
      {notes.map((note) => (
        <li key={note.id} className="mb-4 break-inside-avoid">
          <NoteCard note={note} />
        </li>
      ))}
    </ul>
  );
}
