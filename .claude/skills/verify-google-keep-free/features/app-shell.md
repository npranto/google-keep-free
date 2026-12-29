# App shell and Notes empty state (core flow)

**What it is:** the signed-in Owner's home at `/`: a top bar ("Keep" and a search box), a sidebar ("Note views": Notes, Archive, Trash) and a main area with the page heading "Notes" (the page's one `h1`), the composer ("Take a note...", see `composer.md`) above the Owner's Active Notes as a read-only grid of cards (a list named "Notes"), or "Notes you add appear here" when there are none. When at least one Note is pinned, the grid is split: a "Pinned" heading (shown as PINNED) and a list named "Pinned", then a plain separator with no text, then the list named "Notes" with the rest. With only pinned Notes there is no separator and no "Notes" list. With none pinned, it is the one list "Notes" above. The shared test Owner always has Notes, so the grid shows for it; the empty state shows only when every Note is archived or removed (a proof run can archive the rows and restore them).

**How to get to it:** sign in at `/sign-in` as the test Owner (see the Drive section of `SKILL.md`).

**How to drive it:** `playwright-cli` sign-in, then `snapshot`. Or `npx playwright test e2e/shell.spec.ts`.

**What proves it works:** after sign-in the URL is `/`, the banner shows "Keep", the navigation "Note views" lists Notes, Archive and Trash with Notes marked current, the "Take a note" field is visible, and either the list "Notes" or the text "Notes you add appear here" is visible. The console has 0 errors (Clerk's development-keys warning is expected).

**Gotchas:**

- On Production there is no test Owner, so the first database read of `/` is not proven by a signed-in load. A rejected `DATABASE_URL` is caught earlier, by the `prebuild` connectivity check (`npm run db:check-connection`) that stops the Vercel build, so a bad credential never gets promoted.
- Signing in takes a few seconds: snapshot again if the page still shows the code box.
- There is no sign-out button yet (ticket 18), so end a run by closing the browser.
- The sidebar buttons do nothing yet.
- No screen can pin a Note until 05.03, so see the grouped grid by setting `pinned = true` on a Note row of the test Owner in the database, and put it back afterwards. A pinned Note changes the page for every other run on the shared Owner, so find the grid by the list name "Notes" (the unpinned list keeps it) and a Note by its unique title.
