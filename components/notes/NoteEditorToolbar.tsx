import { CircleAlertIcon, TriangleAlertIcon } from "lucide-react";
import { useState } from "react";

import { PinButton } from "@/components/notes/PinButton";
import type { AutosaveStatus } from "@/components/notes/use-autosave";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// Authored here, never taken from the server (ticket 04, acceptance criterion 2).
const CONFLICT_MESSAGE =
  "This note changed elsewhere. Reload to see the latest version.";

type Props = {
  noteId: string;
  pinned: boolean;
  onPinned: (pinned: boolean) => void;
  status: AutosaveStatus;
  errorMessage: string; // what to say when the status is "error"
  onRetry: () => void;
  onReload: () => void; // the way out of the "conflict" status
};

// The bottom row of the dialog. The status is the live region ui-spec section
// 16 asks for: always in the markup, so a screen reader hears a change in it
// and not a new element. Tickets 05 to 10 add their buttons before the status,
// in the marked place. A button that has state of its own to keep (the pin
// does) gets it from the form, which holds it for as long as the Note is open.
export function NoteEditorToolbar({
  noteId,
  pinned,
  onPinned,
  status,
  errorMessage,
  onRetry,
  onReload,
}: Props) {
  // "Saved" stays in the markup for a moment after the status goes idle, so its
  // opacity can fade instead of the text vanishing. It is true from "saved"
  // until the next save starts or fails.
  const [fadingSaved, setFadingSaved] = useState(false);
  if (status === "saved" && !fadingSaved) setFadingSaved(true);
  if (
    (status === "saving" || status === "error" || status === "conflict") &&
    fadingSaved
  ) {
    setFadingSaved(false);
  }

  // Both the error and the conflict states sit in the same slot and the same
  // row height, so the dialog does not move when either appears.
  const tone =
    status === "error"
      ? "text-destructive"
      : status === "conflict"
        ? "text-warning"
        : "text-muted-foreground";

  return (
    <div className="flex items-center gap-2 border-t px-3 py-2">
      {/* size-8, not the icon button's size-9: the row is sized for min-h-8 below,
          and a taller button would make the dialog jump from loading to loaded.
          No restoreFocus: this button never moves, so nothing needs handing back. */}
      <PinButton
        id={noteId}
        pinned={pinned}
        onPinned={onPinned}
        className="size-8"
      />
      {/* Buttons for color, labels, archive and trash go here (06 to 10). */}
      {/* min-h-8 is the height of the tallest thing this group ever holds, the
          "Try again" button. Without it the row grows when a status appears and
          the dialog jumps. */}
      <div className="ml-auto flex min-h-8 min-w-0 items-center gap-2 text-sm">
        <p role="status" className={cn("min-w-0", tone)}>
          {status === "saving" && "Saving..."}
          {(status === "saved" || (status === "idle" && fadingSaved)) && (
            // invisible, not just transparent: once the fade ends the text is
            // out of the screen reader's reach too.
            <span
              className={cn(
                "transition-[opacity,visibility] duration-500 motion-reduce:transition-none",
                status === "saved" ? "opacity-100" : "invisible opacity-0",
              )}
            >
              Saved
            </span>
          )}
          {status === "error" && (
            <span className="flex items-center gap-1.5">
              <CircleAlertIcon aria-hidden className="size-4 shrink-0" />
              {errorMessage}
            </span>
          )}
          {status === "conflict" && (
            <span className="flex items-center gap-1.5">
              <TriangleAlertIcon aria-hidden className="size-4 shrink-0" />
              {CONFLICT_MESSAGE}
            </span>
          )}
        </p>
        {status === "error" && (
          <Button type="button" variant="outline" size="sm" onClick={onRetry}>
            Try again
          </Button>
        )}
        {status === "conflict" && (
          <Button type="button" variant="outline" size="sm" onClick={onReload}>
            Reload
          </Button>
        )}
      </div>
    </div>
  );
}
