# Pinning a Note from its card

**What it is:** every card in the Notes grid has an always-visible pin button in its top-right corner: an outline icon when the Note is not pinned, a filled one when it is. Pressing it pins or unpins the Note. The icon flips at once, and when the server replies the card moves under the "PINNED" header (or back out of it). If the server refuses, the icon goes back and a toast says "Oops! I couldn't update note at the moment. Please try again." After the card moves, keyboard focus is on that Note's pin button. Pinning from the editor dialog is ticket 05.04 and is not built yet.

**How to get to it:** sign in at `/sign-in` as the test Owner (see the Drive section of `SKILL.md`). The grid is `/`.

**How to drive it:** the button is `role="button"` named "Pin note", with `aria-pressed`, inside the card (`role="article"`). Find the card by its unique title and the button inside it. The groups are lists named "Pinned" (with a "Pinned" heading above it) and "Notes". Or `npx playwright test e2e/pin.spec.ts` (2 tests: the journey, and an axe audit of the button unpinned, pinned and with the toast).

**What proves it works:**

- The icon is on screen with no hover, on desktop and on a 390 px phone, outline for unpinned and filled for pinned. Its name is "Pin note" in both states.
- Click it with the server held back (a route that delays the Server Action POST): `aria-pressed` is `true` and the card is still in the "Notes" list. When the reply lands the card is in the "Pinned" list above every unpinned card, and the "Pinned" heading shows. After a reload it is still there.
- Focus is on that Note's pin button after the move (`document.activeElement`). Tab to a button and press Enter or Space to unpin with the keyboard alone. The page scrolls to the moved card, because focus brings it into view. If focus was moved elsewhere (into Search, say) before the server replied, it stays there.
- Abort the Server Action POST (`route.abort()`) and click: the icon goes back to outline, the card stays where it was, and the toast shows.
- Unpinning the last pinned Note removes the "Pinned" heading and the divider.

**Gotchas:**

- The test Owner has over a thousand Notes (1085 on 2026-12-30), and the grid renders all of them, so a card is found by its unique title and never by position.
- `page.unroute()` with a new arrow function does not remove a route that was added with another one. Use `page.unrouteAll({ behavior: "ignoreErrors" })`, or a held-back route stays on and refuses later pins.
- A Note left pinned by a failed run changes the grid for every other spec. The E2E cleanup waits for in-flight Server Actions, reloads, and unpins whatever the server says is pinned. Check by hand with `document.querySelectorAll('ul[aria-labelledby]').length` (0 means nothing is pinned).
- Never leave a promise that does not settle in a component test of a button that uses `useTransition`: React runs every async transition as one group, so it holds back the optimistic rollback in later tests.
- Production has no test Owner, so this is proven locally and on preview only.
