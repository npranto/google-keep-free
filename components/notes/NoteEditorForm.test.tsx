// @vitest-environment jsdom
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BODY_MAX, TITLE_MAX } from "@/lib/notes/validation";

const { updateNote, pinNote } = vi.hoisted(() => ({
  updateNote: vi.fn(),
  pinNote: vi.fn(),
}));
vi.mock("@/lib/notes/actions", () => ({ updateNote, pinNote }));

// The toast is drawn by <Toaster />, mounted in the (app) layout, so it is not
// in this tree. What matters here is what the pin button asks it to say.
const { toastError } = vi.hoisted(() => ({ toastError: vi.fn() }));
vi.mock("sonner", () => ({ toast: { error: toastError } }));

import { NoteEditorForm } from "./NoteEditorForm";

const ID = "0b6f8f64-6d4e-4d7a-9a0e-3f6f7a1f2a11";
const NOTE = {
  id: ID,
  title: "Groceries",
  body: "Milk",
  version: 3,
  pinned: false,
};
const FAILURE_TOAST =
  "Oops! I couldn't update note at the moment. Please try again.";

const saved = (version: number) => ({ ok: true, data: { id: ID, version } });
const failed = (
  kind: "validation" | "not_found" | "conflict",
  message: string,
) => ({
  ok: false,
  error: { kind, message },
});

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  updateNote.mockReset();
  pinNote.mockReset();
  toastError.mockReset();
});

function mount(note = NOTE) {
  const registerFlush = vi.fn<(flush: () => Promise<boolean>) => () => void>(
    () => vi.fn(),
  );
  const onReload = vi.fn();
  const view = render(
    <NoteEditorForm
      note={note}
      registerFlush={registerFlush}
      onReload={onReload}
    />,
  );
  return {
    ...view,
    registerFlush,
    onReload,
    title: view.getByLabelText("Title") as HTMLInputElement,
    body: view.getByLabelText("Note") as HTMLTextAreaElement,
    status: () => view.getByRole("status"),
  };
}

const type = (field: HTMLElement, value: string) =>
  fireEvent.change(field, { target: { value } });

describe("NoteEditorForm", () => {
  it("shows the whole title and body, and caps both at the server's limits", () => {
    const longBody = "x".repeat(1200);
    const { title, body } = mount({ ...NOTE, body: longBody });

    expect(title.value).toBe("Groceries");
    expect(body.value).toBe(longBody);
    expect(title.maxLength).toBe(TITLE_MAX);
    expect(body.maxLength).toBe(BODY_MAX);
  });

  it("saves 1s after typing stops with the Note's id and version, then shows Saved", async () => {
    updateNote.mockResolvedValue(saved(4));
    const { title, status } = mount();
    expect(status().textContent).toBe("");

    type(title, "Groceries list");
    await act(async () => vi.advanceTimersByTime(999));
    expect(updateNote).not.toHaveBeenCalled();

    await act(async () => vi.advanceTimersByTime(1));
    expect(updateNote).toHaveBeenCalledWith({
      id: ID,
      title: "Groceries list",
      body: "Milk",
      version: 3,
    });
    expect(status().textContent).toBe("Saved");
  });

  it("shows Saving... while the save is on its way", async () => {
    updateNote.mockReturnValue(new Promise(() => {}));
    const { title, status } = mount();

    type(title, "Groceries list");
    await act(async () => vi.advanceTimersByTime(1000));

    expect(status().textContent).toBe("Saving...");
  });

  it("fades Saved out about 2s later, and then it is gone for everyone", async () => {
    updateNote.mockResolvedValue(saved(4));
    const { title, status } = mount();
    type(title, "Groceries list");
    await act(async () => vi.advanceTimersByTime(1000));
    const classes = () => status().firstElementChild!.classList;
    expect(classes().contains("invisible")).toBe(false);

    await act(async () => vi.advanceTimersByTime(2000));

    // Still in the markup so the opacity can fade, but hidden from the screen
    // and from assistive tech once the fade ends.
    expect(classes().contains("opacity-0")).toBe(true);
    expect(classes().contains("invisible")).toBe(true);
  });

  it("sends the version from the last save, not the one it opened with", async () => {
    updateNote.mockResolvedValueOnce(saved(4)).mockResolvedValueOnce(saved(5));
    const { title, body } = mount();

    type(title, "One");
    await act(async () => vi.advanceTimersByTime(1000));
    type(body, "Two");
    await act(async () => vi.advanceTimersByTime(1000));

    expect(updateNote).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ version: 3 }),
    );
    expect(updateNote).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ version: 4 }),
    );
  });

  it("saves at once when a field loses focus", async () => {
    updateNote.mockResolvedValue(saved(4));
    const { title } = mount();

    type(title, "Groceries list");
    await act(async () => fireEvent.blur(title));

    expect(updateNote).toHaveBeenCalledTimes(1);
  });

  it("moves from the title to the body on Enter, without typing a newline", () => {
    const { title, body } = mount();
    title.focus();

    const notPrevented = fireEvent.keyDown(title, { key: "Enter" });

    expect(notPrevented).toBe(false);
    expect(document.activeElement).toBe(body);
  });

  it("does not move on the Enter that confirms an IME candidate", () => {
    const { title } = mount();
    title.focus();

    fireEvent.keyDown(title, { key: "Enter", keyCode: 229 });

    expect(document.activeElement).toBe(title);
  });

  describe("focus on mount", () => {
    it("goes to the title when nothing has focus yet", () => {
      const { title } = mount();
      expect(document.activeElement).toBe(title);
    });

    it("stays where the Owner already put it", () => {
      const other = document.createElement("button");
      document.body.append(other);
      other.focus();

      mount();

      expect(document.activeElement).toBe(other);
      other.remove();
    });

    // After Reload the form is replaced while focus was on its Reload button.
    // The dialog catches the focus that button leaves behind, so it rests on the
    // dialog's own box, which is no choice of the Owner's.
    it("goes to the title when focus has fallen back to the dialog itself", () => {
      const dialog = document.createElement("div");
      dialog.setAttribute("data-slot", "dialog-content");
      dialog.tabIndex = -1;
      document.body.append(dialog);
      dialog.focus();

      const { title } = mount();

      expect(document.activeElement).toBe(title);
      dialog.remove();
    });
  });

  describe("when a save does not go through", () => {
    it("says a Note needs a title or text, and does not ask the server, when both are blank", async () => {
      const { title, body, status, getByRole } = mount();

      type(title, "");
      type(body, "");
      await act(async () => vi.advanceTimersByTime(1000));

      expect(updateNote).not.toHaveBeenCalled();
      expect(status().textContent).toBe("A note needs a title or text.");
      // getByRole throws when there is no such button.
      getByRole("button", { name: "Try again" });
      // The text stays as the Owner left it.
      expect(title.value).toBe("");
    });

    it("says the Note was deleted elsewhere when it is not found, and still offers Try again", async () => {
      updateNote.mockResolvedValue(failed("not_found", "raw server text"));
      const { title, status, getByRole } = mount();

      type(title, "Groceries list");
      await act(async () => vi.advanceTimersByTime(1000));

      expect(status().textContent).toBe(
        "This note could not be saved. It was deleted elsewhere.",
      );
      getByRole("button", { name: "Try again" });
    });

    it.each([
      [
        "a validation message the dialog did not write",
        () =>
          Promise.resolve(
            failed("validation", "Too small: expected number to be >0"),
          ),
      ],
      ["a thrown error", () => Promise.reject(new Error("network down"))],
    ])("gives one generic message for %s", async (_case, fail) => {
      updateNote.mockImplementation(fail);
      const { title, status } = mount();

      type(title, "Groceries list");
      await act(async () => vi.advanceTimersByTime(1000));

      expect(status().textContent).toBe("Couldn't save your changes.");
    });

    it("sends the same text again on Try again, and then shows Saved", async () => {
      updateNote
        .mockResolvedValueOnce(failed("validation", "x"))
        .mockResolvedValueOnce(saved(4));
      const { title, status, getByRole } = mount();
      type(title, "Groceries list");
      await act(async () => vi.advanceTimersByTime(1000));

      await act(async () => getByRole("button", { name: "Try again" }).click());

      expect(updateNote).toHaveBeenCalledTimes(2);
      expect(updateNote).toHaveBeenLastCalledWith(
        expect.objectContaining({ title: "Groceries list", version: 3 }),
      );
      expect(status().textContent).toBe("Saved");
    });
  });

  // The Note changed in another tab: the save is rejected, autosave stops for
  // good, and Reload is the way out. It is not a toast, and not the error state.
  describe("when the note changed elsewhere", () => {
    async function conflicted() {
      updateNote.mockResolvedValue(failed("conflict", "raw server text"));
      const editor = mount();
      type(editor.title, "Groceries list");
      await act(async () => vi.advanceTimersByTime(1000));
      return editor;
    }

    it("shows its own message with a Reload button, not the error state", async () => {
      const { status, getByRole, queryByRole } = await conflicted();

      expect(status().textContent).toBe(
        "This note changed elsewhere. Reload to see the latest version.",
      );
      getByRole("button", { name: "Reload" });
      expect(queryByRole("button", { name: "Try again" })).toBeNull();
      expect(queryByRole("alert")).toBeNull();
    });

    it("sends nothing more however the Owner keeps typing, and the fields stay editable", async () => {
      const { title, body } = await conflicted();
      expect(updateNote).toHaveBeenCalledTimes(1);

      type(title, "Groceries list!");
      type(body, "Milk and eggs");
      fireEvent.blur(title);
      await act(async () => vi.advanceTimersByTime(5000));

      expect(updateNote).toHaveBeenCalledTimes(1);
      expect(title.value).toBe("Groceries list!");
      expect(body.value).toBe("Milk and eggs");
      expect(title.readOnly).toBe(false);
      expect(body.readOnly).toBe(false);
    });

    it("asks its frame to reload when Reload is clicked", async () => {
      const { getByRole, onReload } = await conflicted();

      await act(async () => getByRole("button", { name: "Reload" }).click());

      expect(onReload).toHaveBeenCalledTimes(1);
    });

    it("tells the frame a close may go ahead, because the text is discarded", async () => {
      const { registerFlush } = await conflicted();
      const flush = registerFlush.mock.calls.at(-1)![0];

      await act(async () => {
        expect(await flush()).toBe(true);
      });
    });
  });

  describe("the pin button", () => {
    const pin = (view: ReturnType<typeof mount>) =>
      view.getByRole("button", { name: "Pin note" });
    const pinned = (id = ID, value = true) => ({
      ok: true,
      data: { id, pinned: value },
    });

    // A reply the test sends itself. Never leave one unsettled: React runs every
    // async transition as one group, so a call that never returns would also
    // hold back the icon's rollback in whatever test runs next.
    function pendingReply() {
      let send!: (reply: unknown) => void;
      const reply = new Promise((resolve) => (send = resolve));
      return { reply, send };
    }

    it.each([
      [false, "false"],
      [true, "true"],
    ])("opens %s Note with the button pressed: %s", (value, pressed) => {
      const view = mount({ ...NOTE, pinned: value });

      expect(pin(view).getAttribute("aria-pressed")).toBe(pressed);
    });

    it("flips at once, asks to pin, and stays pinned when the server accepts", async () => {
      const { reply, send } = pendingReply();
      pinNote.mockReturnValue(reply);
      const view = mount();

      await act(async () => pin(view).click());

      expect(pinNote).toHaveBeenCalledWith({ id: ID, pinned: true });
      expect(pin(view).getAttribute("aria-pressed")).toBe("true");

      await act(async () => send(pinned()));
      // The Note is not fetched again, so the form itself keeps the new value.
      expect(pin(view).getAttribute("aria-pressed")).toBe("true");
      expect(toastError).not.toHaveBeenCalled();
    });

    it("asks to unpin a pinned Note, and stays unpinned when the server accepts", async () => {
      pinNote.mockResolvedValue(pinned(ID, false));
      const view = mount({ ...NOTE, pinned: true });

      await act(async () => pin(view).click());

      expect(pinNote).toHaveBeenCalledWith({ id: ID, pinned: false });
      expect(pin(view).getAttribute("aria-pressed")).toBe("false");
    });

    it("pins and unpins again from where the last accepted pin left it", async () => {
      pinNote
        .mockResolvedValueOnce(pinned())
        .mockResolvedValueOnce(pinned(ID, false));
      const view = mount();

      await act(async () => pin(view).click());
      await act(async () => pin(view).click());

      expect(pinNote.mock.calls).toEqual([
        [{ id: ID, pinned: true }],
        [{ id: ID, pinned: false }],
      ]);
      expect(pin(view).getAttribute("aria-pressed")).toBe("false");
    });

    it("goes back and shows the toast when the server refuses", async () => {
      pinNote.mockResolvedValue({
        ok: false,
        error: { kind: "not_found", message: "This note could not be pinned" },
      });
      const view = mount();

      await act(async () => pin(view).click());

      expect(pin(view).getAttribute("aria-pressed")).toBe("false");
      expect(toastError).toHaveBeenCalledWith(FAILURE_TOAST);
    });

    it("goes back and shows the toast when the call itself fails", async () => {
      pinNote.mockRejectedValue(new TypeError("offline"));
      const view = mount();

      await act(async () => pin(view).click());

      expect(pin(view).getAttribute("aria-pressed")).toBe("false");
      expect(toastError).toHaveBeenCalledWith(FAILURE_TOAST);
    });

    it("leaves the typed text, the status and the save's version alone", async () => {
      pinNote.mockResolvedValue(pinned());
      updateNote
        .mockResolvedValueOnce(saved(4))
        .mockResolvedValueOnce(saved(5));
      const view = mount();

      type(view.title, "Groceries list");
      await act(async () => pin(view).click());

      expect(view.title.value).toBe("Groceries list");
      // The pin is not a save: the status is still waiting for the typed text.
      expect(view.status().textContent).toBe("");
      expect(updateNote).not.toHaveBeenCalled();

      await act(async () => vi.advanceTimersByTime(1000));
      expect(updateNote).toHaveBeenLastCalledWith({
        id: ID,
        title: "Groceries list",
        body: "Milk",
        version: 3,
      });
      expect(view.status().textContent).toBe("Saved");

      // A pin after the save changes neither the status nor the next version.
      await act(async () => pin(view).click());
      expect(view.status().textContent).toBe("Saved");
      type(view.body, "Milk, eggs");
      await act(async () => vi.advanceTimersByTime(1000));
      expect(updateNote).toHaveBeenLastCalledWith({
        id: ID,
        title: "Groceries list",
        body: "Milk, eggs",
        version: 4,
      });
    });

    it("keeps a save that is still on its way, and the pin asked for meanwhile", async () => {
      const save = pendingReply();
      updateNote.mockReturnValue(save.reply);
      pinNote.mockResolvedValue(pinned());
      const view = mount();

      type(view.title, "Groceries list");
      await act(async () => vi.advanceTimersByTime(1000));
      expect(view.status().textContent).toBe("Saving...");

      await act(async () => pin(view).click());
      expect(pinNote).toHaveBeenCalledWith({ id: ID, pinned: true });
      expect(pin(view).getAttribute("aria-pressed")).toBe("true");
      expect(view.status().textContent).toBe("Saving...");

      await act(async () => save.send(saved(4)));
      expect(view.status().textContent).toBe("Saved");
      expect(pin(view).getAttribute("aria-pressed")).toBe("true");
    });
  });

  describe("the flush it hands to its frame", () => {
    it("registers one on mount, and the frame can use it to save at once", async () => {
      updateNote.mockResolvedValue(saved(4));
      const { title, registerFlush } = mount();
      expect(registerFlush).toHaveBeenCalledTimes(1);
      const flush = registerFlush.mock.calls[0][0];

      type(title, "Groceries list");
      let kept: boolean | undefined;
      await act(async () => {
        kept = await flush();
      });

      expect(kept).toBe(true);
      expect(updateNote).toHaveBeenCalledTimes(1);
    });

    it("tells the frame it failed, so the frame can hold the close", async () => {
      updateNote.mockResolvedValue(failed("validation", "x"));
      const { title, registerFlush } = mount();
      const flush = registerFlush.mock.calls[0][0];

      type(title, "Groceries list");
      let kept: boolean | undefined;
      await act(async () => {
        kept = await flush();
      });

      expect(kept).toBe(false);
    });

    it("lets go of it when the form goes away", () => {
      const { registerFlush, unmount } = mount();
      const unregister = registerFlush.mock.results[0].value;

      unmount();

      expect(unregister).toHaveBeenCalledTimes(1);
    });
  });
});
