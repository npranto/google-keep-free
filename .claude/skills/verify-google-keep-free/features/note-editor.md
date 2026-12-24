# Note editor dialog

**What it is:** clicking a Note card in the grid opens that Note in a centered dialog, with its title and body in two editable fields, no Save button, and a status in the bottom row ("Saving...", then "Saved", or an error with "Try again"). An open Note is `?note=<id>` on the current address, so Back, Forward, a refresh and a pasted link all work.

**How to get to it:** sign in at `/sign-in` as the test Owner (see the Drive section of `SKILL.md`) and click any card in the Notes grid. Or open `/?note=<uuid>` directly.

**How to drive it:** the card is a link named after its title. `playwright-cli` sign-in, create a Note with the composer, `snapshot`, click the link named by the title. The dialog is `role="dialog"` named "Edit note", the fields are labelled "Title" and "Note", and the status is `role="status"`. Or `npx playwright test e2e/note-editor.spec.ts` (24 tests, including three axe audits).

**What proves it works:**

- Opening adds `?note=<id>` with no page load. Back closes the dialog and Forward reopens it. A refresh, a pasted link or a new tab opens it over the same grid.
- Typing, then stopping for 1 s, shows "Saving..." then "Saved", which fades after about 2 s. Blur, closing and hiding the tab save at once. After a reload the new text is there, and the grid card behind the dialog already showed it.
- Escape, the X and a click on the overlay close it and put focus back on that card's link. Tab never leaves the dialog.
- Clearing both fields shows "A note needs a title or text." with "Try again", and Escape keeps the dialog open until there is text again.
- An id that matches no Note, or is not a UUID, shows "This note no longer exists." (a non-UUID makes no request). A failed load shows "Couldn't load this note." with Retry. Both messages are `role="alert"`.
- The dialog does not change size or position when a status appears, when an error shows, or when the Note finishes loading (three E2E tests pin this).

**Gotchas:**

- The test Owner's Notes are shared and never cleaned up (hundreds now): use a unique title and find the card by it.
- An open dialog hides the grid from role queries (`aria-hidden`), so find the grid behind it with `includeHidden`.
- `playwright.config.ts` reuses any server already on port 3000. A `next dev` server runs React effects twice, so the dialog fetches twice and the "failed load" test can fail there. Prove it on a production build.
- Playwright cannot hide a tab for real (`visibilityState` stays `"visible"`). Tab-hide saving is simulated in the E2E and in a headed run; do the real switch by hand.
- `fill()` ignores `maxlength`. To check the 300 and 20,000 character caps, use `keyboard.insertText`.
- A save that can never succeed (a Note changed in another tab, or being offline) keeps the dialog open: closing waits for the last save. Back or a refresh get out, and drop the unsaved edit. Ticket 04 adds the conflict banner and Reload.
- Production has no test Owner, so this is proven locally and on preview only.
