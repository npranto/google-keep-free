import AxeBuilder from "@axe-core/playwright";
import type { Locator, Page, Request } from "@playwright/test";

import { expect, test } from "./fixtures";
import { signInAsOwner } from "./sign-in";

// The shared test Owner's Notes are never cleaned up (02.03.02 "Decisions"), so
// each test makes its own Notes with unique titles. A pinned Note is the one
// thing that would change the grid for every other spec, so this one always
// unpins what it pinned, even when it fails halfway.
const uniqueTitle = (label: string) =>
  `E2E ${label} ${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

const card = (page: Page, title: string) =>
  page.getByRole("article").filter({ hasText: title });
const pinButton = (page: Page, title: string) =>
  card(page, title).getByRole("button", { name: "Pin note" });
const pinnedList = (page: Page) => page.getByRole("list", { name: "Pinned" });
const otherNotes = (page: Page) => page.getByRole("list", { name: "Notes" });

// What a wait gets after a Server Action: the action, then a re-render of the
// whole grid, which holds every Note the shared test Owner ever made (over a
// thousand). That can take longer than the default 5 s when workers run in
// parallel (#158).
const AFTER_SAVE = { timeout: 15_000 };

async function createNote(page: Page, title: string) {
  await page.getByRole("textbox", { name: "Take a note", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByLabel("Note", { exact: true }).fill("Written by E2E");
  await page.getByRole("button", { name: "Close" }).click();
  await expect(card(page, title)).toBeVisible(AFTER_SAVE);
}

// Holds every Server Action back for a while, so the moment between the click
// and the server's reply lasts long enough to look at.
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

// Page order, top to bottom.
async function top(locator: Locator) {
  const box = await locator.boundingBox();
  expect(box).not.toBeNull();
  return box!.y;
}

// A button is on screen as soon as the server has rendered it, but a click or a
// key before React has hydrated the page is lost without a trace. The grid holds
// over a thousand cards, so that gap (about 0.2 s alone, longer under load) is
// wide enough to hit after a reload. React keeps a button's props on the element
// once it has hydrated it.
async function hydrated(button: Locator) {
  await expect
    .poll(
      () =>
        button.evaluate((element) =>
          Object.keys(element).some((key) => key.startsWith("__reactProps")),
        ),
      { timeout: 30_000 },
    )
    .toBe(true);
}

// Counts the Server Actions still on their way, so the cleanup can wait for them.
// The icon flips before the server has answered, so the icon alone says nothing
// about what was saved.
function watchServerActions(page: Page) {
  let inFlight = 0;
  const isAction = (request: Request) =>
    request.method() === "POST" && "next-action" in request.headers();
  page.on("request", (request) => {
    if (isAction(request)) inFlight += 1;
  });
  const done = (request: Request) => {
    if (isAction(request)) inFlight -= 1;
  };
  page.on("requestfinished", done);
  page.on("requestfailed", done);
  return { settled: () => expect.poll(() => inFlight).toBe(0) };
}

// Leaves the shared test Owner with nothing pinned, whatever the test did. It
// waits for the saves still in flight, then reads the server's answer with a
// reload, and only then unpins and waits for the card to leave PINNED.
async function unpinIfPinned(
  page: Page,
  title: string,
  actions: ReturnType<typeof watchServerActions>,
) {
  await actions.settled();
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await page.reload();
  const shown = await card(page, title)
    .waitFor({ timeout: 10_000 })
    .then(() => true)
    .catch(() => false);
  if (!shown || (await pinnedList(page).getByText(title).count()) === 0) return;

  await hydrated(pinButton(page, title));
  await pinButton(page, title).click();
  // Longer than a test's own waits: this is cleanup, so a slow reply from the
  // database must not leave a Note pinned for every other spec.
  await expect(pinnedList(page).getByText(title)).toHaveCount(0, {
    timeout: 15_000,
  });
}

// An error thrown in `finally` replaces the one thrown in `try`, so a cleanup
// that fails after the test already failed would hide the real cause. It is
// logged instead, and only thrown when the test itself had passed.
async function cleanUp(testPassed: boolean, run: () => Promise<void>) {
  try {
    await run();
  } catch (error) {
    if (testPassed) throw error;
    console.error("The pin cleanup failed as well:", error);
  }
}

test.describe("pin a Note from its card", () => {
  test("pins it under PINNED, keeps it there after a reload, and unpins it from the keyboard", async ({
    page,
  }) => {
    await signInAsOwner(page);
    const actions = watchServerActions(page);
    const first = uniqueTitle("pin first");
    const second = uniqueTitle("pin second");
    await createNote(page, first);
    await createNote(page, second);

    let passed = false;
    try {
      // The icon is an outline until the Note is pinned, and always on screen.
      await expect(pinButton(page, second)).toBeVisible();
      await expect(pinButton(page, second)).toHaveAttribute(
        "aria-pressed",
        "false",
      );

      // The icon flips at once. The card stays where it is until the server
      // replies, so for a moment it is pinned and still in the old group.
      await slowServerActions(page, 1500);
      await pinButton(page, second).click();
      await expect(pinButton(page, second)).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      await expect(otherNotes(page).getByText(second)).toBeVisible();

      // Then the card moves under PINNED, above the other Note.
      await expect(pinnedList(page).getByText(second)).toBeVisible(AFTER_SAVE);
      await expect(page.getByRole("heading", { name: "Pinned" })).toBeVisible();
      await expect(otherNotes(page).getByText(first)).toBeVisible();
      expect(await top(card(page, second))).toBeLessThan(
        await top(card(page, first)),
      );

      // Focus is on that Note's pin button, not lost to the page.
      await expect(pinButton(page, second)).toBeFocused();

      // It stays pinned after a reload.
      await page.reload();
      await expect(pinnedList(page).getByText(second)).toBeVisible();
      await expect(pinButton(page, second)).toHaveAttribute(
        "aria-pressed",
        "true",
      );

      // Unpin with the keyboard alone: focus the button, press Enter.
      await hydrated(pinButton(page, second));
      await pinButton(page, second).focus();
      await page.keyboard.press("Enter");
      await expect(otherNotes(page).getByText(second)).toBeVisible(AFTER_SAVE);
      await expect(pinnedList(page).getByText(second)).toHaveCount(0);
      await expect(pinButton(page, second)).toHaveAttribute(
        "aria-pressed",
        "false",
      );
      await expect(pinButton(page, second)).toBeFocused();
      passed = true;
    } finally {
      await cleanUp(passed, () => unpinIfPinned(page, second, actions));
    }
  });

  test("axe finds no violations on the pin button unpinned, pinned, or with the failure toast", async ({
    page,
  }) => {
    await signInAsOwner(page);
    const actions = watchServerActions(page);
    const title = uniqueTitle("pin axe");
    await createNote(page, title);

    // Only the parts this ticket adds are audited: the grid holds every Note the
    // test Owner has ever made, and the rest of the page is other tickets'.
    const audit = (...selectors: string[]) =>
      selectors
        .reduce(
          (axe, selector) => axe.include(selector),
          new AxeBuilder({ page }),
        )
        .analyze();
    // A new Note sorts first among the unpinned ones.
    const newestCard = 'ul[aria-label="Notes"] > li:first-child';

    let passed = false;
    try {
      await expect(card(page, title)).toBeVisible();
      expect((await audit(newestCard)).violations).toEqual([]);

      // The failure toast, with the icon back to its outline.
      await page.route(
        (url) => url.pathname === "/",
        (route) => {
          const request = route.request();
          return request.method() === "POST" && request.headers()["next-action"]
            ? route.abort()
            : route.fallback();
        },
      );
      await pinButton(page, title).click();
      // Waits for the toast to finish sliding in, so its contrast is not read
      // while it is still partly see-through.
      await expect(
        page.locator('[data-sonner-toast][data-mounted="true"]'),
      ).toBeVisible();
      await expect
        .poll(() =>
          page
            .locator("[data-sonner-toast]")
            .first()
            .evaluate((el) => getComputedStyle(el).opacity),
        )
        .toBe("1");
      await expect(pinButton(page, title)).toHaveAttribute(
        "aria-pressed",
        "false",
      );
      expect(
        (await audit(newestCard, 'section[aria-label^="Notifications"]'))
          .violations,
      ).toEqual([]);
      await page.unrouteAll({ behavior: "wait" });

      // Pinned.
      await pinButton(page, title).click();
      await expect(pinnedList(page).getByText(title)).toBeVisible(AFTER_SAVE);
      expect((await audit("ul[aria-labelledby]")).violations).toEqual([]);
      passed = true;
    } finally {
      await cleanUp(passed, () => unpinIfPinned(page, title, actions));
    }
  });
});

const dialog = (page: Page) => page.getByRole("dialog", { name: "Edit note" });
const dialogPin = (page: Page) =>
  dialog(page).getByRole("button", { name: "Pin note" });
// An open dialog hides everything behind it from assistive tech (aria-hidden),
// so the grid under it is found with includeHidden: it is still on screen.
const pinnedBehind = (page: Page) =>
  page.getByRole("list", { name: "Pinned", includeHidden: true });
const othersBehind = (page: Page) =>
  page.getByRole("list", { name: "Notes", includeHidden: true });
const cardLink = (page: Page, title: string) =>
  page.getByRole("link", { name: title, exact: true });

// Opens a Note and waits for its form: the pin button is part of it, so it is
// there only once the whole Note has loaded.
async function openNote(page: Page, title: string) {
  await cardLink(page, title).click();
  await expect(dialogPin(page)).toBeVisible(AFTER_SAVE);
}

// Closing goes back in history, which is asynchronous: opening again before it
// has finished would leave the address, and so the dialog, unchanged.
async function closeNote(page: Page) {
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toHaveCount(0);
}

test.describe("pin a Note from the editor dialog", () => {
  // The delayed Server Actions stay on until the cleanup. Removing the route
  // while one is waiting makes the preview's bypass route answer twice ("Route
  // is already handled!") and the request is lost.
  test("pins it from the toolbar, shows it under PINNED, and unpins it on the next visit", async ({
    page,
  }) => {
    // Every action re-renders a grid of over a thousand cards (#158), and each
    // one here is held back 1.5 s on top of that.
    test.slow();
    await signInAsOwner(page);
    const actions = watchServerActions(page);
    const title = uniqueTitle("dialog pin");
    await createNote(page, title);

    let passed = false;
    try {
      // An unpinned Note opens with the button not pressed.
      await openNote(page, title);
      await expect(dialogPin(page)).toHaveAttribute("aria-pressed", "false");

      // The icon flips before the server has replied, and the card behind
      // stays where it is until then.
      await slowServerActions(page, 1500);
      await dialogPin(page).click();
      await expect(dialogPin(page)).toHaveAttribute("aria-pressed", "true");
      await expect(othersBehind(page).getByText(title)).toBeVisible();

      // Pinned for good: the icon stays pressed, with the dialog still open,
      // and the card behind has moved under PINNED.
      await expect(pinnedBehind(page).getByText(title)).toBeVisible(AFTER_SAVE);
      await expect(dialogPin(page)).toHaveAttribute("aria-pressed", "true");
      await closeNote(page);
      await expect(pinnedList(page).getByText(title)).toBeVisible();

      // Reopened, the Note is still pinned. Unpin it.
      await openNote(page, title);
      await expect(dialogPin(page)).toHaveAttribute("aria-pressed", "true");
      await dialogPin(page).click();
      await expect(dialogPin(page)).toHaveAttribute("aria-pressed", "false");
      await expect(pinnedBehind(page).getByText(title)).toHaveCount(
        0,
        AFTER_SAVE,
      );
      await closeNote(page);
      await expect(otherNotes(page).getByText(title)).toBeVisible();

      // And it opens unpressed after a reload, not from a stale copy.
      await page.reload();
      await openNote(page, title);
      await expect(dialogPin(page)).toHaveAttribute("aria-pressed", "false");
      // Closed, so the cleanup's reload does not open it again over the grid.
      await closeNote(page);
      passed = true;
    } finally {
      await cleanUp(passed, () => unpinIfPinned(page, title, actions));
    }
  });

  test("a pin while a save is still on its way loses neither", async ({
    page,
  }) => {
    test.slow();
    await signInAsOwner(page);
    const actions = watchServerActions(page);
    const title = uniqueTitle("dialog pin during save");
    const edited = `${title} edited`;
    await createNote(page, title);

    let passed = false;
    try {
      await openNote(page, title);
      await slowServerActions(page, 1500);
      await dialog(page).getByLabel("Title", { exact: true }).fill(edited);
      await expect(dialog(page).getByRole("status")).toHaveText("Saving...", {
        timeout: 5_000,
      });

      // The pin is asked for while the save is still out. Both reach the server.
      await dialogPin(page).click();
      await expect(dialogPin(page)).toHaveAttribute("aria-pressed", "true");
      await expect(dialog(page).getByRole("status")).toHaveText("Saved", {
        timeout: 10_000,
      });
      await expect(dialogPin(page)).toHaveAttribute("aria-pressed", "true");
      // The pin has landed once the card behind has moved. Closing before that
      // would be held up by nothing, but the reload below would not wait for it.
      await expect(pinnedBehind(page).getByText(edited)).toBeVisible(
        AFTER_SAVE,
      );
      await closeNote(page);

      // The edited title is saved, and the Note is under PINNED, after a reload.
      await page.reload();
      await expect(pinnedList(page).getByText(edited)).toBeVisible(AFTER_SAVE);
      await openNote(page, edited);
      await expect(dialogPin(page)).toHaveAttribute("aria-pressed", "true");
      // Closed, so the cleanup's reload does not open it again over the grid.
      await closeNote(page);
      passed = true;
    } finally {
      await cleanUp(passed, () => unpinIfPinned(page, edited, actions));
    }
  });
});
