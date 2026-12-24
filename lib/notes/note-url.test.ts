// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const ID = "0b6f8f64-6d4e-4d7a-9a0e-3f6f7a1f2a11";

// The module remembers, in memory, whether this page session pushed the entry
// it is about to close. A fresh import is a fresh page load.
async function freshModule() {
  vi.resetModules();
  return import("./note-url");
}

// jsdom runs history.back() asynchronously and then fires popstate.
function nextPopstate() {
  return new Promise<void>((resolve) =>
    window.addEventListener("popstate", () => resolve(), { once: true }),
  );
}

beforeEach(() => {
  window.history.replaceState(null, "", "/");
});

afterEach(() => vi.restoreAllMocks());

describe("noteHref", () => {
  it("adds the note to the current query and keeps the view and label", async () => {
    const { noteHref } = await freshModule();
    expect(noteHref("?view=archive&label=work", ID)).toBe(
      `?view=archive&label=work&note=${ID}`,
    );
  });

  it("replaces a note that is already there", async () => {
    const { noteHref } = await freshModule();
    expect(noteHref(`?note=other&view=trash`, ID)).toBe(
      `?note=${ID}&view=trash`,
    );
  });

  it("works with an empty query", async () => {
    const { noteHref } = await freshModule();
    expect(noteHref("", ID)).toBe(`?note=${ID}`);
  });
});

describe("readNoteParam", () => {
  it("returns the id", async () => {
    const { readNoteParam } = await freshModule();
    expect(readNoteParam(`?view=archive&note=${ID}`)).toBe(ID);
  });

  it("returns null when there is no note, or it is empty", async () => {
    const { readNoteParam } = await freshModule();
    expect(readNoteParam("")).toBeNull();
    expect(readNoteParam("?view=archive")).toBeNull();
    expect(readNoteParam("?note=")).toBeNull();
  });

  it("returns a foreign value as typed, so the caller decides what it means", async () => {
    const { readNoteParam } = await freshModule();
    expect(readNoteParam("?note=../../x")).toBe("../../x");
  });
});

describe("openNote", () => {
  it("pushes one history entry that keeps the rest of the query", async () => {
    const { openNote } = await freshModule();
    window.history.replaceState(null, "", "/?view=archive");
    const entries = window.history.length;

    openNote(ID);

    expect(window.location.search).toBe(`?view=archive&note=${ID}`);
    expect(window.history.length).toBe(entries + 1);
  });
});

describe("closeNote", () => {
  it("goes back when this page session opened the note, so Forward reopens it", async () => {
    const { openNote, closeNote } = await freshModule();
    openNote(ID);
    const popped = nextPopstate();

    closeNote();
    await popped;

    expect(window.location.search).toBe("");
    // The entry is still ahead of us: Forward reopens the dialog.
    const reopened = nextPopstate();
    window.history.forward();
    await reopened;
    expect(window.location.search).toBe(`?note=${ID}`);
  });

  it("strips the note without adding or losing an entry after a hard load", async () => {
    const { closeNote } = await freshModule();
    window.history.replaceState(null, "", `/?view=archive&note=${ID}`);
    const entries = window.history.length;

    closeNote();

    expect(window.location.search).toBe("?view=archive");
    expect(window.history.length).toBe(entries);
  });

  it("leaves a bare path when the note was the only parameter", async () => {
    const { closeNote } = await freshModule();
    window.history.replaceState(null, "", `/?note=${ID}`);

    closeNote();

    expect(window.location.pathname + window.location.search).toBe("/");
  });

  it("only goes back once for one opening", async () => {
    const { openNote, closeNote } = await freshModule();
    openNote(ID);
    const back = vi.spyOn(window.history, "back");
    const popped = nextPopstate();
    closeNote();
    await popped;
    expect(back).toHaveBeenCalledTimes(1);

    // A second close, from a dialog that is still on screen while the first
    // traversal finishes, must not walk further back and leave the app. The
    // only way to see that is to watch for the call: history.back() never
    // changes history.length, and its effect on the address comes later.
    closeNote();

    expect(back).toHaveBeenCalledTimes(1);
    expect(window.location.search).toBe("");
  });
});
