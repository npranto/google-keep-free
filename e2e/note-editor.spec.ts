import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";

import { expect, test } from "./fixtures";
import { signInAsOwner } from "./sign-in";

// The shared test Owner's Notes are never cleaned up (02.03.02 "Decisions"), so
// each test makes its own Note with a unique title and finds it by that title.
const uniqueTitle = (label: string) =>
  `E2E ${label} ${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

const dialog = (page: Page) => page.getByRole("dialog", { name: "Edit note" });
const cardLink = (page: Page, title: string) =>
  page.getByRole("link", { name: title, exact: true });
// An open dialog hides everything behind it from assistive tech (aria-hidden),
// so the grid under it is found with includeHidden: it is still on screen.
const gridBehind = (page: Page) =>
  page.getByRole("list", { name: "Notes", includeHidden: true });

const titleField = (page: Page) =>
  dialog(page).getByLabel("Title", { exact: true });
const bodyField = (page: Page) =>
  dialog(page).getByLabel("Note", { exact: true });
const status = (page: Page) => dialog(page).getByRole("status");

// Holds every Server Action (a save) back for a while, so a state that lasts a
// moment, such as "Saving...", stays long enough to be seen.
async function slowServerActions(page: Page, ms: number) {
  await page.route(
    (url) => url.pathname === "/",
    async (route) => {
      const request = route.request();
      if (request.method() === "POST" && request.headers()["next-action"]) {
        await new Promise((resolve) => setTimeout(resolve, ms));
      }
      await route.fallback();
    },
  );
}

async function createNote(page: Page, title: string, body = "Written by E2E") {
  await page.getByRole("textbox", { name: "Take a note", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByLabel("Note", { exact: true }).fill(body);
  await page.getByRole("button", { name: "Close" }).click();
  // A save is a Server Action and then a re-render of the whole grid, which
  // holds every Note the shared test Owner ever made (over a thousand). That
  // can take longer than the default 5 s when workers run in parallel (#158).
  await expect(cardLink(page, title)).toBeVisible({ timeout: 15_000 });
}

// The id of the Note the URL points at.
function openNoteId(page: Page) {
  const id = new URL(page.url()).searchParams.get("note");
  expect(id).not.toBeNull();
  return id!;
}

test.describe("note editor dialog: opening and closing", () => {
  test("a click opens the Note over the grid at ?note=<id>, with no page load", async ({
    page,
  }) => {
    await signInAsOwner(page);
    const title = uniqueTitle("open");
    await createNote(page, title);
    // A full page load would drop this marker.
    await page.evaluate(() => ((window as { stayed?: boolean }).stayed = true));

    await cardLink(page, title).click();

    await expect(dialog(page)).toBeVisible();
    expect(openNoteId(page)).toMatch(/^[0-9a-f-]{36}$/);
    await expect(gridBehind(page)).toBeVisible();
    expect(
      await page.evaluate(() => (window as { stayed?: boolean }).stayed),
    ).toBe(true);
  });

  // The ticket's test plan: "the grid and its scroll are still behind it".
  // Opening and closing must not move what the Owner was looking at.
  test("opening and closing a Note leaves the grid's scroll where it was", async ({
    page,
  }) => {
    await signInAsOwner(page);
    // The grid scrolls inside <main>, not the window. The shared test Owner has
    // hundreds of Notes, so there is something to scroll past.
    const main = page.locator("main");
    const card = page.getByRole("article").nth(12);
    await card.scrollIntoViewIfNeeded();
    const before = await main.evaluate((element) => element.scrollTop);
    expect(before, "the grid needs enough cards to scroll").toBeGreaterThan(0);

    await card.getByRole("link").click();
    await expect(dialog(page)).toBeVisible();
    expect(await main.evaluate((element) => element.scrollTop)).toBe(before);

    await page.keyboard.press("Escape");
    await expect(dialog(page)).toHaveCount(0);
    expect(await main.evaluate((element) => element.scrollTop)).toBe(before);
  });

  // The link is a box laid over its card, and its focus ring is drawn around it.
  // A bottom margin on it (from the card's own spacing rule) once left its last
  // 8px uncovered, so the ring stopped short of the card's edge. Found while
  // verifying locally.
  test("the card link covers the whole card, so its focus ring surrounds it", async ({
    page,
  }) => {
    await signInAsOwner(page);
    const title = uniqueTitle("ring");
    await createNote(page, title, "Milk\nEggs\nBread");

    const card = await page
      .getByRole("article")
      .filter({ hasText: title })
      .boundingBox();
    const link = await cardLink(page, title).boundingBox();

    // The card has a 1px border and the link fills inside it: 2px at most.
    expect(card).not.toBeNull();
    expect(link).not.toBeNull();
    expect(card!.height - link!.height).toBeLessThanOrEqual(2);
    expect(card!.width - link!.width).toBeLessThanOrEqual(2);
    expect(link!.y - card!.y).toBeLessThanOrEqual(2);
  });

  test("Back closes the dialog and Forward reopens it", async ({ page }) => {
    await signInAsOwner(page);
    const title = uniqueTitle("history");
    await createNote(page, title);

    await cardLink(page, title).click();
    await expect(dialog(page)).toBeVisible();
    const id = openNoteId(page);

    await page.goBack();
    await expect(dialog(page)).toHaveCount(0);
    expect(new URL(page.url()).searchParams.has("note")).toBe(false);

    await page.goForward();
    await expect(dialog(page)).toBeVisible();
    expect(openNoteId(page)).toBe(id);
  });

  test("Escape and the Close button close it, and Back from the grid does not reopen it", async ({
    page,
  }) => {
    await signInAsOwner(page);
    const title = uniqueTitle("close");
    await createNote(page, title);
    const entries = await page.evaluate(() => window.history.length);

    await cardLink(page, title).click();
    await expect(dialog(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog(page)).toHaveCount(0);

    await cardLink(page, title).click();
    await dialog(page).getByRole("button", { name: "Close" }).click();
    await expect(dialog(page)).toHaveCount(0);

    // Each close popped the entry its open pushed: history did not grow.
    expect(await page.evaluate(() => window.history.length)).toBe(entries + 1);
    expect(new URL(page.url()).searchParams.has("note")).toBe(false);
  });

  test("a refresh keeps the dialog open, and closing it strips only the note", async ({
    page,
  }) => {
    await signInAsOwner(page);
    const title = uniqueTitle("refresh");
    await createNote(page, title);
    await cardLink(page, title).click();
    await expect(dialog(page)).toBeVisible();
    const id = openNoteId(page);

    await page.reload();

    await expect(dialog(page)).toBeVisible();
    expect(openNoteId(page)).toBe(id);
    await page.keyboard.press("Escape");
    await expect(dialog(page)).toHaveCount(0);
    expect(new URL(page.url()).search).toBe("");
    // Still on the app, not sent somewhere else by going back.
    await expect(page.getByRole("list", { name: "Notes" })).toBeVisible();
  });

  test("the card link is a real address, so a new tab opens the dialog on a hard load", async ({
    page,
    context,
  }) => {
    await signInAsOwner(page);
    const title = uniqueTitle("newtab");
    await createNote(page, title);

    const href = await cardLink(page, title).getAttribute("href");
    expect(href).toMatch(/^\?note=[0-9a-f-]{36}$/);

    // A modified click is the browser's, not ours: no dialog opens here.
    const opened = context.waitForEvent("page");
    await cardLink(page, title).click({ modifiers: ["ControlOrMeta"] });
    const tab = await opened;
    await expect(dialog(tab)).toBeVisible();
    await expect(dialog(page)).toHaveCount(0);
  });
});

test.describe("note editor dialog: a Note that is not there", () => {
  test("an id that matches no Note says so, keeps the page behind it, and Close strips the id", async ({
    page,
  }) => {
    await signInAsOwner(page);
    const missing = "0b6f8f64-6d4e-4d7a-9a0e-3f6f7a1f2a11";
    // router.refresh() asks the server for a fresh render, an RSC request.
    const refreshed = page.waitForResponse((response) =>
      response.url().includes("_rsc="),
    );

    await page.goto(`/?note=${missing}`);

    await expect(dialog(page)).toContainText("This note no longer exists.");
    // Announced, not only shown: focus is on Close, so a screen reader would
    // otherwise never hear why there is nothing to edit.
    await expect(dialog(page).getByRole("alert")).toHaveText(
      "This note no longer exists.",
    );
    // That server re-render must not close the dialog or drop the id.
    await refreshed;
    await expect(dialog(page)).toBeVisible();
    expect(openNoteId(page)).toBe(missing);

    await dialog(page).getByRole("button", { name: "Close" }).click();
    await expect(dialog(page)).toHaveCount(0);
    expect(new URL(page.url()).search).toBe("");
  });

  test("an id that is not a UUID is not found and never reaches the API", async ({
    page,
  }) => {
    await signInAsOwner(page);
    const requests: string[] = [];
    page.on("request", (request) => {
      if (new URL(request.url()).pathname.startsWith("/api/")) {
        requests.push(request.url());
      }
    });

    await page.goto("/?note=../../x");

    await expect(dialog(page)).toContainText("This note no longer exists.");
    expect(requests).toEqual([]);
  });

  test("a failed load says so and Retry loads it again", async ({ page }) => {
    await signInAsOwner(page);
    const title = uniqueTitle("retry");
    await createNote(page, title);
    await cardLink(page, title).click();
    await expect(dialog(page)).toBeVisible();
    const id = openNoteId(page);
    await page.keyboard.press("Escape");
    // Closing goes back in history, which is asynchronous. Opening again before
    // it has finished would leave the address, and so the dialog, unchanged.
    await expect(dialog(page)).toHaveCount(0);

    // The next load of this Note fails once, then goes through.
    let failed = false;
    await page.route(`**/api/notes/${id}`, (route) => {
      if (failed) return route.continue();
      failed = true;
      return route.fulfill({ status: 500, body: "{}" });
    });
    await cardLink(page, title).click();

    await expect(dialog(page)).toContainText("Couldn't load this note.");
    // Only the message is the alert: the reader does not read the button out.
    await expect(dialog(page).getByRole("alert")).toHaveText(
      "Couldn't load this note.",
    );
    await dialog(page).getByRole("button", { name: "Retry" }).click();
    await expect(dialog(page)).not.toContainText("Couldn't load this note.");
    await expect(dialog(page)).toBeVisible();
  });
});

test.describe("note editor dialog: editing", () => {
  test("opens a body longer than the card preview in full, with focus in the title", async ({
    page,
  }) => {
    await signInAsOwner(page);
    const title = uniqueTitle("long");
    const longBody = "0123456789".repeat(120);
    await createNote(page, title, longBody);

    await cardLink(page, title).click();

    await expect(titleField(page)).toHaveValue(title);
    await expect(bodyField(page)).toHaveValue(longBody);
    await expect(titleField(page)).toBeFocused();
  });

  test("saves with no button: Saving..., Saved, then the status fades, and the grid and a reload show it", async ({
    page,
  }) => {
    await signInAsOwner(page);
    const title = uniqueTitle("autosave");
    await createNote(page, title);
    await slowServerActions(page, 600);
    await cardLink(page, title).click();
    await expect(titleField(page)).toBeFocused();
    const entries = await page.evaluate(() => window.history.length);
    const id = openNoteId(page);

    const edited = `${title} edited`;
    await titleField(page).fill(edited);

    await expect(status(page)).toHaveText("Saving...");
    await expect(status(page)).toHaveText("Saved");
    await expect(status(page).getByText("Saved")).toBeHidden();

    // A save re-renders the page behind the dialog (revalidatePath). The dialog,
    // its address and the history must come through that untouched, and the
    // card behind it already shows the new title.
    await expect(dialog(page)).toBeVisible();
    expect(openNoteId(page)).toBe(id);
    expect(await page.evaluate(() => window.history.length)).toBe(entries);
    await expect(
      page.getByRole("link", {
        name: edited,
        exact: true,
        includeHidden: true,
      }),
    ).toBeAttached();

    await page.keyboard.press("Escape");
    await expect(dialog(page)).toHaveCount(0);
    await expect(cardLink(page, edited)).toBeVisible();

    await page.reload();
    await expect(cardLink(page, edited)).toBeVisible();
    await cardLink(page, edited).click();
    await expect(titleField(page)).toHaveValue(edited);
  });

  test("keeps what was typed when Escape is pressed at once", async ({
    page,
  }) => {
    await signInAsOwner(page);
    const title = uniqueTitle("escape");
    await createNote(page, title);
    await cardLink(page, title).click();
    await expect(titleField(page)).toBeFocused();

    const edited = `${title} edited`;
    await titleField(page).fill(edited);
    await page.keyboard.press("Escape");
    await expect(dialog(page)).toHaveCount(0);

    await page.reload();
    await expect(cardLink(page, edited)).toBeVisible();
  });

  // The page's clock is paused, so the one second wait can never end here: only
  // the flush itself can have saved.
  test("saves the moment a field loses focus, without waiting for the pause", async ({
    page,
  }) => {
    await signInAsOwner(page);
    const title = uniqueTitle("blur");
    await createNote(page, title);
    await cardLink(page, title).click();
    await expect(titleField(page)).toBeFocused();
    await page.clock.install();
    await page.clock.pauseAt(new Date(Date.now() + 60_000));

    await titleField(page).fill(`${title} edited`);
    await bodyField(page).click();

    await expect(status(page)).toHaveText("Saved");
  });

  // Simulated, not a real tab switch: Playwright cannot hide a tab, so the page
  // is told it was hidden. What this proves is that the hook listens and saves.
  test("saves when the tab is hidden (simulated), without waiting for the pause", async ({
    page,
  }) => {
    await signInAsOwner(page);
    const title = uniqueTitle("hidden");
    await createNote(page, title);
    await cardLink(page, title).click();
    await expect(titleField(page)).toBeFocused();
    await page.clock.install();
    await page.clock.pauseAt(new Date(Date.now() + 60_000));

    await titleField(page).fill(`${title} edited`);
    await page.evaluate(() => {
      Object.defineProperty(document, "visibilityState", {
        value: "hidden",
        configurable: true,
      });
      document.dispatchEvent(new Event("visibilitychange"));
    });

    await expect(status(page)).toHaveText("Saved");
  });

  test("typing is not disturbed when a save re-renders the page behind the dialog", async ({
    page,
  }) => {
    await signInAsOwner(page);
    const title = uniqueTitle("typing");
    await createNote(page, title, "start");
    await cardLink(page, title).click();
    await expect(titleField(page)).toBeFocused();

    // "start" is one line, so End puts the caret after it on every platform.
    await bodyField(page).press("End");
    await page.keyboard.type(" first");
    await expect(status(page)).toHaveText("Saved");
    // The save has gone through and the page behind was re-rendered. Keep going
    // in the same field: the caret must still be at the end and focus intact.
    await page.keyboard.type(" second");

    await expect(bodyField(page)).toBeFocused();
    await expect(bodyField(page)).toHaveValue("start first second");
  });

  // The loading skeleton used to be two bars of its own height, so the dialog
  // grew and slid up the moment the Note arrived, on every open. It now has the
  // form's three rows. The text size differs between phones and desktops, so
  // both are measured. Found while verifying locally.
  for (const [name, viewport] of [
    ["desktop", { width: 1280, height: 800 }],
    ["mobile", { width: 390, height: 844 }],
  ] as const) {
    test(`keeps its size and place from loading to loaded (${name})`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await signInAsOwner(page);
      const title = uniqueTitle(`load ${name}`);
      await createNote(page, title, "Milk\nEggs\nBread");

      // Hold the Note back so the loading frame is on screen long enough to measure.
      await page.route("**/api/notes/*", async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        await route.fallback();
      });
      await cardLink(page, title).click();
      const loadingFrame = dialog(page).locator("[aria-busy='true']");
      await expect(loadingFrame).toBeVisible();
      const settle = () =>
        dialog(page).evaluate((element) =>
          Promise.all(
            element.getAnimations().map((animation) => animation.finished),
          ),
        );
      await settle();
      const loading = await dialog(page).boundingBox();

      await expect(titleField(page)).toBeVisible();
      await settle();
      const loaded = await dialog(page).boundingBox();

      expect(loaded).toEqual(loading);
    });
  }

  // The status row used to be only as tall as its text, so the dialog grew and
  // slid up the first time a status appeared. Found while verifying locally.
  test("keeps its size and place when the status appears, changes and shows an error", async ({
    page,
  }) => {
    await signInAsOwner(page);
    const title = uniqueTitle("shift");
    await createNote(page, title);
    await cardLink(page, title).click();
    await expect(titleField(page)).toBeFocused();
    // The open animation scales the dialog, so measure once it has finished.
    await dialog(page).evaluate((element) =>
      Promise.all(
        element.getAnimations().map((animation) => animation.finished),
      ),
    );
    const resting = await dialog(page).boundingBox();

    await titleField(page).fill(`${title} edited`);
    await expect(status(page)).toHaveText("Saved");
    expect(await dialog(page).boundingBox()).toEqual(resting);

    await titleField(page).fill("");
    await bodyField(page).fill("");
    await expect(status(page)).toHaveText("A note needs a title or text.");
    await expect(
      dialog(page).getByRole("button", { name: "Try again" }),
    ).toBeVisible();
    expect(await dialog(page).boundingBox()).toEqual(resting);
  });

  test("stays open with the error and the text when it cannot be saved, and closes once it can", async ({
    page,
  }) => {
    await signInAsOwner(page);
    const title = uniqueTitle("blank");
    await createNote(page, title);
    await cardLink(page, title).click();
    await expect(titleField(page)).toBeFocused();

    await titleField(page).fill("");
    await bodyField(page).fill("");
    await expect(status(page)).toHaveText("A note needs a title or text.");
    await expect(
      dialog(page).getByRole("button", { name: "Try again" }),
    ).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(dialog(page)).toBeVisible();
    expect(openNoteId(page)).toBeTruthy();

    await titleField(page).fill(`${title} restored`);
    await page.keyboard.press("Escape");
    await expect(dialog(page)).toHaveCount(0);
    await expect(cardLink(page, `${title} restored`)).toBeVisible();
  });

  test("keeps focus inside the dialog, and returns it to the card when it closes", async ({
    page,
  }) => {
    await signInAsOwner(page);
    const title = uniqueTitle("focus");
    await createNote(page, title);
    await cardLink(page, title).click();
    await expect(titleField(page)).toBeFocused();

    for (let press = 0; press < 6; press++) {
      await page.keyboard.press("Tab");
      await expect(dialog(page).locator(":focus")).toHaveCount(1);
    }

    await page.keyboard.press("Escape");
    await expect(dialog(page)).toHaveCount(0);
    await expect(cardLink(page, title)).toBeFocused();
  });
});

// Two tabs of one signed-in browser share a session, so a second page can edit
// the Note the first one has open. It saves a new title and closes, which leaves
// the first page on a version the server has moved past: its next save is
// rejected. Ticket 04 (#134).
const CONFLICT_MESSAGE =
  "This note changed elsewhere. Reload to see the latest version.";

async function openNote(page: Page, label: string) {
  await signInAsOwner(page);
  const title = uniqueTitle(label);
  await createNote(page, title);
  await cardLink(page, title).click();
  await expect(titleField(page)).toBeFocused();
  return { title, id: openNoteId(page) };
}

async function saveInAnotherTab(page: Page, id: string, title: string) {
  const other = await page.context().newPage();
  await other.goto(`/?note=${id}`);
  await titleField(other).fill(title);
  await expect(status(other)).toHaveText("Saved");
  await other.close();
}

test.describe("note editor dialog: a Note changed in another tab", () => {
  test("shows the changed-elsewhere message with Reload, and sends no more saves while it is up", async ({
    page,
  }) => {
    const { title, id } = await openNote(page, "conflict");
    await saveInAnotherTab(page, id, `${title} from the other tab`);

    const saves: string[] = [];
    page.on("request", (request) => {
      if (request.method() === "POST" && request.headers()["next-action"]) {
        saves.push(request.url());
      }
    });
    await titleField(page).fill(`${title} mine`);

    await expect(status(page)).toHaveText(CONFLICT_MESSAGE);
    await expect(
      dialog(page).getByRole("button", { name: "Reload" }),
    ).toBeVisible();
    await expect(
      dialog(page).getByRole("button", { name: "Try again" }),
    ).toHaveCount(0);
    const sentSoFar = saves.length;
    expect(sentSoFar).toBe(1);

    // Typing, and moving focus between the fields (a blur would save at once):
    // the fields stay editable, and nothing more reaches the server.
    await titleField(page).fill(`${title} mine, still typing`);
    await bodyField(page).click();
    await bodyField(page).fill("more text");
    await titleField(page).click();
    await expect(titleField(page)).toHaveValue(`${title} mine, still typing`);
    await expect(status(page)).toHaveText(CONFLICT_MESSAGE);
    expect(saves.length).toBe(sentSoFar);
  });

  test("Reload shows the other tab's version, clears the message, and saving works again", async ({
    page,
  }) => {
    const { title, id } = await openNote(page, "reload");
    const theirs = `${title} from the other tab`;
    await saveInAnotherTab(page, id, theirs);
    await titleField(page).fill(`${title} mine`);
    await expect(status(page)).toHaveText(CONFLICT_MESSAGE);

    await dialog(page).getByRole("button", { name: "Reload" }).click();

    await expect(titleField(page)).toHaveValue(theirs);
    // The Reload button is gone, so focus must not be left on the dialog's box.
    await expect(titleField(page)).toBeFocused();
    await expect(status(page)).toHaveText("");
    await expect(
      dialog(page).getByRole("button", { name: "Reload" }),
    ).toHaveCount(0);
    // The card behind the dialog stops showing the old text, too.
    await expect(
      page.getByRole("link", {
        name: theirs,
        exact: true,
        includeHidden: true,
      }),
    ).toBeAttached();

    await titleField(page).fill(`${theirs}, then more`);
    await expect(status(page)).toHaveText("Saved");
  });

  test("Escape closes at once and discards the text, instead of getting stuck", async ({
    page,
  }) => {
    const { title, id } = await openNote(page, "discard");
    const theirs = `${title} from the other tab`;
    await saveInAnotherTab(page, id, theirs);
    await titleField(page).fill(`${title} mine`);
    await expect(status(page)).toHaveText(CONFLICT_MESSAGE);

    await page.keyboard.press("Escape");
    await expect(dialog(page)).toHaveCount(0);

    await page.reload();
    await expect(cardLink(page, theirs)).toBeVisible();
    await expect(cardLink(page, `${title} mine`)).toHaveCount(0);
  });

  // The message is longer than the room left beside the toolbar's buttons, and
  // the font differs between machines (it wrapped on CI when the pin button
  // arrived, and not on a Mac). The row reserves two lines, so wrapping onto a
  // second line moves nothing. A 390 px phone needs three lines, and still
  // grows (see features/note-editor.md): the toolbar needs a new layout for
  // narrow dialogs before the buttons of tickets 06 to 10 arrive.
  test("keeps its size and place when the message appears", async ({
    page,
  }) => {
    const { title, id } = await openNote(page, "conflict shift");
    await dialog(page).evaluate((element) =>
      Promise.all(
        element.getAnimations().map((animation) => animation.finished),
      ),
    );
    const resting = await dialog(page).boundingBox();
    await saveInAnotherTab(page, id, `${title} from the other tab`);

    await titleField(page).fill(`${title} mine`);
    await expect(status(page)).toHaveText(CONFLICT_MESSAGE);

    expect(await dialog(page).boundingBox()).toEqual(resting);
  });
});

// Only the dialog is audited, so an issue elsewhere on the page cannot fail this
// ticket. #145 runs axe over the whole app and reuses this dependency.
test.describe("note editor dialog: accessibility", () => {
  // axe reads colors, so the open animation must be over before it looks.
  async function settled(page: Page) {
    await dialog(page).evaluate((element) =>
      Promise.all(
        element.getAnimations().map((animation) => animation.finished),
      ),
    );
  }

  const auditDialog = (page: Page) =>
    new AxeBuilder({ page }).include('[role="dialog"]').analyze();

  test("the dialog and its live region are named, and axe finds no violations", async ({
    page,
  }) => {
    await signInAsOwner(page);
    const title = uniqueTitle("axe");
    await createNote(page, title);
    await cardLink(page, title).click();
    await expect(titleField(page)).toBeFocused();
    await settled(page);

    // Named by its title, and the status is announced politely.
    await expect(dialog(page)).toBeVisible();
    await expect(status(page)).toBeAttached();
    expect((await auditDialog(page)).violations).toEqual([]);
  });

  test("axe finds no violations in the error state either", async ({
    page,
  }) => {
    await signInAsOwner(page);
    const title = uniqueTitle("axe error");
    await createNote(page, title);
    await cardLink(page, title).click();
    await expect(titleField(page)).toBeFocused();

    await titleField(page).fill("");
    await bodyField(page).fill("");
    await expect(status(page)).toHaveText("A note needs a title or text.");
    await settled(page);

    expect((await auditDialog(page)).violations).toEqual([]);
  });

  test("axe finds no violations in the changed-elsewhere state either", async ({
    page,
  }) => {
    const { title, id } = await openNote(page, "axe conflict");
    await saveInAnotherTab(page, id, `${title} from the other tab`);
    await titleField(page).fill(`${title} mine`);
    await expect(status(page)).toHaveText(CONFLICT_MESSAGE);
    await settled(page);

    expect((await auditDialog(page)).violations).toEqual([]);
  });

  test("axe finds no violations in the not-found state", async ({ page }) => {
    await signInAsOwner(page);
    await page.goto("/?note=0b6f8f64-6d4e-4d7a-9a0e-3f6f7a1f2a11");
    await expect(dialog(page)).toContainText("This note no longer exists.");
    await settled(page);

    expect((await auditDialog(page)).violations).toEqual([]);
  });
});
