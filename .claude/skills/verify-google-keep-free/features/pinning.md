# Pinning a Note, from its card or from the editor dialog

**What it is:** every card in the Notes grid has an always-visible pin button in its top-right corner: an outline icon when the Note is not pinned, a filled one when it is. Pressing it pins or unpins the Note. The icon flips at once, and when the server replies the card moves under the "PINNED" header (or back out of it). If the server refuses, the icon goes back and a toast says "Oops! I couldn't update note at the moment. Please try again." After the card moves, keyboard focus is on that Note's pin button. The editor dialog has the same button at the left of its bottom row: it opens pressed for a pinned Note and not pressed for an unpinned one, flips at once, and the card behind the dialog moves under (or out of) PINNED when the server replies. Pinning does not touch the typed text, the autosave status or the Note's version, and a pin asked for while a save is still on its way keeps both. Pinning an Archived Note through a pasted link is refused by the server and ends in the toast, until ticket 06 hides the button there.

**How to get to it:** sign in at `/sign-in` as the test Owner (see the Drive section of `SKILL.md`). The grid is `/`.

**How to drive it:** the button is `role="button"` named "Pin note", with `aria-pressed`, inside the card (`role="article"`). Find the card by its unique title and the button inside it. The groups are lists named "Pinned" (with a "Pinned" heading above it) and "Notes". In the dialog it is the same button (`role="button"` named "Pin note") inside `role="dialog"` named "Edit note", and the groups behind it are found with `includeHidden`. Or `npx playwright test e2e/pin.spec.ts` (4 tests: the card journey, an axe audit of the card button unpinned, pinned and with the toast, the dialog journey, and a pin during a save).

**What proves it works:**

- The icon is on screen with no hover, on desktop and on a 390 px phone, outline for unpinned and filled for pinned. Its name is "Pin note" in both states.
- Click it with the server held back (a route that delays the Server Action POST): `aria-pressed` is `true` and the card is still in the "Notes" list. When the reply lands the card is in the "Pinned" list above every unpinned card, and the "Pinned" heading shows. After a reload it is still there.
- Focus is on that Note's pin button after the move (`document.activeElement`). Tab to a button and press Enter or Space to unpin with the keyboard alone. The page scrolls to the moved card, because focus brings it into view. If focus was moved elsewhere (into Search, say) before the server replied, it stays there.
- Abort the Server Action POST (`route.abort()`) and click: the icon goes back to outline, the card stays where it was, and the toast shows.
- Unpinning the last pinned Note removes the "Pinned" heading and the divider.
- In the dialog: open a Note, `aria-pressed` is `false` and the icon is an outline. Click it with the server held back: `aria-pressed` is `true` at once and the card behind is still in "Notes". When the reply lands the card is under "Pinned", the icon is still filled, and the dialog is still open. Close and reopen: still pressed. Unpin there and the "Pinned" heading goes. Abort the Server Action POST and click: the icon goes back and the toast shows above the dialog.
- In the dialog, type a new title, wait for "Saving...", click pin: after "Saved" and a reload the new title is there and the Note is under "Pinned".

**Gotchas:**

- The test Owner has over a thousand Notes (1085 on 2026-12-30), and the grid renders all of them, so a card is found by its unique title and never by position.
- `page.unroute()` with a new arrow function does not remove a route that was added with another one. Use `page.unrouteAll({ behavior: "ignoreErrors" })`, or a held-back route stays on and refuses later pins.
- A Note left pinned by a failed run changes the grid for every other spec. The E2E cleanup waits for in-flight Server Actions, reloads, and unpins whatever the server says is pinned. Check by hand with `document.querySelectorAll('ul[aria-labelledby]').length` (0 means nothing is pinned).
- Never leave a promise that does not settle in a component test of a button that uses `useTransition`: React runs every async transition as one group, so it holds back the optimistic rollback in later tests.
- An open dialog makes the grid `aria-hidden`, and a reload with `?note=` in the address opens it again, so a cleanup that reloads must close the dialog first or it will not find the card's button.
- Production has no test Owner, so this is proven locally and on preview only.
