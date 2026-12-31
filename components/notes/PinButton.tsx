"use client";

import { PinIcon } from "lucide-react";
import { useEffect, useOptimistic, useRef, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { pinNote } from "@/lib/notes/actions";
import { cn } from "@/lib/utils";

// Authored here, never taken from the server (ui-spec section 15).
const FAILURE_MESSAGE =
  "Oops! I couldn't update note at the moment. Please try again.";

// The Note whose pin button should take focus once its card has moved. Pinning
// moves a card to the other group, so React builds a new card and throws the
// pressed button away, which drops focus to the page. The button cannot hand
// focus on itself: it no longer exists when the page re-renders. So the click
// leaves the Note id here, and the button that mounts for that Note picks it up.
let focusAfterMove: string | null = null;

// The icon-only pin toggle for a Note. The label never changes ("Pin note"):
// `aria-pressed` carries the state, and the shape (filled or outline) shows it
// to everyone else, so colour is never the only signal (ui-spec section 17).
//
// `restoreFocus` is for a button inside a grid card, which moves. A button that
// does not move (the editor dialog's) leaves it off, so it can never pull focus
// out of the dialog when the card behind it is rebuilt.
//
// `onPinned` is for a button whose `pinned` does not come from the server's next
// render. A grid card gets the new value when the page re-renders; the editor
// dialog holds the Note it fetched once, so it keeps the accepted value itself.
// Without it the icon would fall back to the old value when the pin settles.
export function PinButton({
  id,
  pinned,
  restoreFocus = false,
  onPinned,
  className,
}: {
  id: string;
  pinned: boolean;
  restoreFocus?: boolean;
  onPinned?: (pinned: boolean) => void;
  className?: string;
}) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [isPending, startTransition] = useTransition();
  // Only the icon is optimistic. The value drops back to the `pinned` prop when
  // the transition ends, so a rejection needs no hand-written rollback.
  const [shownPinned, setShownPinned] = useOptimistic(pinned);

  // Runs when this button is built, and again when its own pin settles. The
  // first catches a button built after the move. The second catches one that
  // never moved (no new card was built), so the request is never left over for
  // some later button of this Note to pick up.
  useEffect(() => {
    if (!isPending && restoreFocus && focusAfterMove === id) {
      focusAfterMove = null;
      // Only while focus is still where the pin left it: on this button, or on
      // the page because the pressed button was thrown away. An Owner who has
      // tabbed on (into Search, say) while the server was replying keeps focus
      // where they put it.
      const { activeElement } = document;
      if (
        activeElement === document.body ||
        activeElement === buttonRef.current
      ) {
        buttonRef.current?.focus();
      }
    }
  }, [id, restoreFocus, isPending]);

  function toggle() {
    // The value asked for, never "flip whatever is stored": a retry or a double
    // click then ends in the same state (pinNote sets, it does not flip).
    const next = !shownPinned;
    if (restoreFocus) focusAfterMove = id;
    startTransition(async () => {
      setShownPinned(next);
      let accepted = false;
      try {
        accepted = (await pinNote({ id, pinned: next })).ok;
      } catch {
        // A network failure rejects the call itself. Same outcome as a refusal.
      }
      if (accepted) {
        onPinned?.(next);
      } else {
        // Nothing moves on a refusal, so the button keeps its focus. The slot
        // may by now hold a later pin's request, which is not ours to clear.
        if (focusAfterMove === id) focusAfterMove = null;
        toast.error(FAILURE_MESSAGE);
      }
    });
  }

  return (
    <Button
      ref={buttonRef}
      type="button"
      variant="ghost"
      size="icon"
      aria-label="Pin note"
      aria-pressed={shownPinned}
      data-pin-note={id}
      className={className}
      onClick={toggle}
    >
      <PinIcon aria-hidden className={cn(shownPinned && "fill-current")} />
    </Button>
  );
}
