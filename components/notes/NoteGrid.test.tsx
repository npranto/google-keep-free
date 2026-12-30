// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

// Each card's link reads the current address, which only exists inside Next.js.
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
}));
// Each card's pin button calls a Server Action, which reaches the database. This
// test only draws the grid, so the action is never called.
vi.mock("@/lib/notes/actions", () => ({ pinNote: vi.fn() }));

import type { NoteCardData } from "@/lib/notes/card";

import { NoteGrid } from "./NoteGrid";

afterEach(cleanup);

function card(title: string, pinned = false): NoteCardData {
  return { id: `id-${title}`, title, preview: "", color: "default", pinned };
}

const titlesIn = (list: HTMLElement) =>
  within(list)
    .getAllByRole("heading", { level: 2 })
    .map((heading) => heading.textContent);

const pinnedHeading = () => screen.queryByRole("heading", { name: "Pinned" });
const pinnedList = () => screen.queryByRole("list", { name: "Pinned" });
const notesList = () => screen.queryByRole("list", { name: "Notes" });
const dividers = () => screen.queryAllByRole("separator");

// True when `first` comes before `second` in the page.
const comesBefore = (first: HTMLElement, second: HTMLElement) =>
  Boolean(
    first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING,
  );

describe("NoteGrid grouped, with pinned and unpinned Notes", () => {
  const notes = [
    card("Pinned one", true),
    card("Pinned two", true),
    card("Other one"),
    card("Other two"),
  ];

  it("shows the PINNED header, the pinned Notes, a divider, then the others", () => {
    render(<NoteGrid notes={notes} grouped />);

    const heading = pinnedHeading();
    const pinned = pinnedList();
    const [divider] = dividers();
    const others = notesList();
    expect(heading).not.toBeNull();
    expect(pinned).not.toBeNull();
    expect(divider).toBeDefined();
    expect(others).not.toBeNull();

    expect(comesBefore(heading!, pinned!)).toBe(true);
    expect(comesBefore(pinned!, divider)).toBe(true);
    expect(comesBefore(divider, others!)).toBe(true);
  });

  it("keeps the order it was given inside each group", () => {
    render(<NoteGrid notes={notes} grouped />);

    expect(titlesIn(pinnedList()!)).toEqual(["Pinned one", "Pinned two"]);
    expect(titlesIn(notesList()!)).toEqual(["Other one", "Other two"]);
  });

  it("puts a pinned Note in the pinned group wherever it sits in the input", () => {
    render(
      <NoteGrid
        notes={[card("Other one"), card("Pinned one", true), card("Other two")]}
        grouped
      />,
    );

    expect(titlesIn(pinnedList()!)).toEqual(["Pinned one"]);
    expect(titlesIn(notesList()!)).toEqual(["Other one", "Other two"]);
  });

  it("draws a plain divider, with no text", () => {
    render(<NoteGrid notes={notes} grouped />);

    expect(dividers()).toHaveLength(1);
    expect(dividers()[0].textContent).toBe("");
    expect(screen.queryByText(/others/i)).toBeNull();
  });

  it("makes the header a heading, so it is in the page outline", () => {
    render(<NoteGrid notes={notes} grouped />);

    expect(pinnedHeading()).not.toBeNull();
    expect(pinnedHeading()!.className).toContain("uppercase");
  });
});

describe("NoteGrid grouped, with no pinned Note", () => {
  it("renders one flat grid, with no header and no divider", () => {
    render(<NoteGrid notes={[card("One"), card("Two")]} grouped />);

    expect(pinnedHeading()).toBeNull();
    expect(dividers()).toHaveLength(0);
    expect(screen.getAllByRole("list")).toHaveLength(1);
    expect(titlesIn(notesList()!)).toEqual(["One", "Two"]);
  });
});

describe("NoteGrid grouped, with only pinned Notes", () => {
  it("shows the header and the Notes, and no divider", () => {
    render(<NoteGrid notes={[card("One", true), card("Two", true)]} grouped />);

    expect(pinnedHeading()).not.toBeNull();
    expect(titlesIn(pinnedList()!)).toEqual(["One", "Two"]);
    expect(dividers()).toHaveLength(0);
    expect(screen.getAllByRole("list")).toHaveLength(1);
  });
});

describe("NoteGrid not grouped", () => {
  it("renders one flat grid, even when some Notes are pinned", () => {
    render(<NoteGrid notes={[card("One", true), card("Two")]} />);

    expect(pinnedHeading()).toBeNull();
    expect(dividers()).toHaveLength(0);
    expect(screen.getAllByRole("list")).toHaveLength(1);
    expect(titlesIn(notesList()!)).toEqual(["One", "Two"]);
  });
});
