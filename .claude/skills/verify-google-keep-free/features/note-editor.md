# Note editor dialog

**What it is:** clicking a Note card in the grid opens that Note in a centered dialog, with its title and body in two editable fields, no Save button, and a status in the bottom row ("Saving...", then "Saved", an error with "Try again", or "This note changed elsewhere" with "Reload"). An open Note is `?note=<id>` on the current address, so Back, Forward, a refresh and a pasted link all work.

**How to get to it:** sign in at `/sign-in` as the test Owner (see the Drive section of `SKILL.md`) and click any card in the Notes grid. Or open `/?note=<uuid>` directly.

**How to drive it:** the card is a link named after its title. `playwright-cli` sign-in, create a Note with the composer, `snapshot`, click the link named by the title. The dialog is `role="dialog"` named "Edit note", the fields are labelled "Title" and "Note", and the status is `role="status"`. Or `npx playwright test e2e/note-editor.spec.ts` (29 tests, including four axe audits).

**What proves it works:**

- Opening adds `?note=<id>` with no page load. Back closes the dialog and Forward reopens it. A refresh, a pasted link or a new tab opens it over the same grid.
- Typing, then stopping for 1 s, shows "Saving..." then "Saved", which fades after about 2 s. Blur, closing and hiding the tab save at once. After a reload the new text is there, and the grid card behind the dialog already showed it.
- Escape, the X and a click on the overlay close it and put focus back on that card's link. Tab never leaves the dialog.
- Clearing both fields shows "A note needs a title or text." with "Try again", and Escape keeps the dialog open until there is text again.
- An id that matches no Note, or is not a UUID, shows "This note no longer exists." (a non-UUID makes no request). A failed load shows "Couldn't load this note." with Retry. Both messages are `role="alert"`.
- A Note changed in another tab: that tab's next save is rejected, and the status becomes "This note changed elsewhere. Reload to see the latest version." with a "Reload" button (an amber icon, no toast, no "Try again"). The fields stay editable but nothing more is sent. Reload shows the other tab's text, clears the message, moves focus to the title and refreshes the card behind the dialog, and saving works again. Escape, the X or the overlay close it at once and discard what was typed since.
- The bottom row has a "Pin note" button at the left, pressed for a pinned Note. It pins and unpins without touching the text, the status or the version (see [pinning.md](pinning.md)).
- The dialog does not change size or position when a status appears, when an error or the changed-elsewhere message shows, or when the Note finishes loading (four E2E tests pin this at desktop width). The status row reserves two lines, because the changed-elsewhere message wraps beside the pin button on some machines' fonts. On a 390 px phone that message needs three lines, so the dialog still grows 20 px there (it grew 8 px before the pin button); the toolbar needs a layout for narrow dialogs before tickets 06 to 10 add four more buttons.

**Gotchas:**

- The test Owner's Notes are shared and never cleaned up (hundreds now): use a unique title and find the card by it.
- An open dialog hides the grid from role queries (`aria-hidden`), so find the grid behind it with `includeHidden`.
- `playwright.config.ts` reuses any server already on port 3000. A `next dev` server runs React effects twice, so the dialog fetches twice and the "failed load" test can fail there. Prove it on a production build.
- Playwright cannot hide a tab for real (`visibilityState` stays `"visible"`). Tab-hide saving is simulated in the E2E and in a headed run; do the real switch by hand.
- `fill()` ignores `maxlength`. To check the 300 and 20,000 character caps, use `keyboard.insertText`.
- To make a conflict, two pages of one signed-in browser context share the session: open the same `?note=<id>` in a second page, edit and wait for "Saved", close it, then type in the first page. In `playwright-cli` that is `tab-new`, `tab-close` and `tab-select`. The E2E helpers are `openNote` and `saveInAnotherTab`.
- A save that can never succeed for another reason (being offline, or a Note deleted elsewhere, which only the database can do until Trash exists) still keeps the dialog open: closing waits for the last save. Back or a refresh get out, and drop the unsaved edit. A conflict is the exception: it closes at once. Ticket 07 inherits the deleted-elsewhere case.
- Production has no test Owner, so this is proven locally and on preview only.
