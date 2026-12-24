// The one place that knows an open Note is `?note=<id>` on the current URL
// (ADR 0003). Opening pushes a history entry with the browser's native
// pushState, which Next.js folds into its router. Closing pops that entry, or
// strips the parameter when there is nothing to pop. Nothing here talks to the
// Next router, so opening and closing never re-render the grid.

const NOTE_PARAM = "note";

// True when this page session pushed the entry that is open now, so the entry
// below it is the page we came from. It is in memory on purpose: a refresh is a
// hard load that did not push anything, and Next's own history.state stays
// untouched.
//
// This holds only while openNote is the one way a `?note=` address is created in
// a page session. A browser Back leaves the flag set, which is right: the entry
// it left is still ahead, and Forward reopens it. A Note opened any other way
// (router.push, a <Link>) could be closed by a history.back() past an entry this
// session never pushed, and leave the view or the app. If a ticket needs another
// way to open a Note, send it through openNote, or keep the pushed address here
// and go back only while it still matches.
let pushedByThisSession = false;

// The query that opens a Note, keeping every other parameter (`view`, `label`).
// Relative, so it resolves against whatever path the page is on.
export function noteHref(search: string, id: string): string {
  const params = new URLSearchParams(search);
  params.set(NOTE_PARAM, id);
  return `?${params.toString()}`;
}

// The raw value, or null when there is none. Whether it is a real id is the
// reader's call, so a foreign value still opens the "no longer exists" state.
export function readNoteParam(search: string): string | null {
  return new URLSearchParams(search).get(NOTE_PARAM) || null;
}

export function openNote(id: string): void {
  window.history.pushState(null, "", noteHref(window.location.search, id));
  pushedByThisSession = true;
}

// Every way of closing the dialog comes through here. Going back keeps Forward
// working. With no entry of ours to go back to (a refresh, a pasted link, a new
// tab), going back could leave the app, so the parameter is stripped in place.
export function closeNote(): void {
  if (pushedByThisSession) {
    pushedByThisSession = false;
    window.history.back();
    return;
  }

  const { pathname, search, hash } = window.location;
  const params = new URLSearchParams(search);
  params.delete(NOTE_PARAM);
  const query = params.toString();
  window.history.replaceState(
    null,
    "",
    `${pathname}${query && `?${query}`}${hash}`,
  );
}
