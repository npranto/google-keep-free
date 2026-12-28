// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useAutosave } from "./use-autosave";

type Props = Parameters<typeof useAutosave>[0];
type Save = Props["save"];

const SAVED: Awaited<ReturnType<Save>> = { ok: true, data: null };
const FAILED: Awaited<ReturnType<Save>> = {
  ok: false,
  error: { kind: "not_found", message: "This note could not be saved" },
};
const CONFLICT: Awaited<ReturnType<Save>> = {
  ok: false,
  error: { kind: "conflict", message: "This note changed elsewhere" },
};
const EMPTY = { title: "", body: "" };

// Testing Library only cleans up on its own when afterEach is a global, and
// Vitest does not expose it as one here.
beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  // Drops the override from changeTab and falls back to jsdom's own value.
  Reflect.deleteProperty(document, "visibilityState");
});

function changeTab(state: "visible" | "hidden") {
  Object.defineProperty(document, "visibilityState", {
    value: state,
    configurable: true,
  });
  document.dispatchEvent(new Event("visibilitychange"));
}

function mount(save: Save, values = EMPTY) {
  return renderHook((props: Props) => useAutosave(props), {
    initialProps: { values, save },
  });
}

describe("useAutosave", () => {
  it("saves once with the latest values, 1s after the last edit", async () => {
    const save = vi.fn<Save>().mockResolvedValue(SAVED);
    const { rerender } = mount(save);

    rerender({ values: { title: "Gro", body: "" }, save });
    act(() => vi.advanceTimersByTime(600));
    rerender({ values: { title: "Groceries", body: "" }, save });
    act(() => vi.advanceTimersByTime(999));
    expect(save).not.toHaveBeenCalled();

    await act(async () => vi.advanceTimersByTime(1));
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith({ title: "Groceries", body: "" });
  });

  it("saves at once on flush and cancels the timer, so an edit is not saved twice", async () => {
    const save = vi.fn<Save>().mockResolvedValue(SAVED);
    const { result, rerender } = mount(save);

    rerender({ values: { title: "Groceries", body: "" }, save });
    await act(async () => result.current.flush());
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith({ title: "Groceries", body: "" });

    await act(async () => vi.advanceTimersByTime(5000));
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("does not save a note that was never edited", async () => {
    const save = vi.fn<Save>().mockResolvedValue(SAVED);
    const { result } = mount(save, { title: "Groceries", body: "milk" });

    await act(async () => vi.advanceTimersByTime(5000));
    await act(async () => result.current.flush());

    expect(save).not.toHaveBeenCalled();
  });

  it("does not save again on flush when nothing changed since the last save", async () => {
    const save = vi.fn<Save>().mockResolvedValue(SAVED);
    const { result, rerender } = mount(save);

    rerender({ values: { title: "Groceries", body: "" }, save });
    await act(async () => vi.advanceTimersByTime(1000));
    expect(save).toHaveBeenCalledTimes(1);

    await act(async () => result.current.flush());
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("does not save an edit that was typed and then undone", async () => {
    const save = vi.fn<Save>().mockResolvedValue(SAVED);
    const { result, rerender } = mount(save, { title: "Groceries", body: "" });

    rerender({ values: { title: "Groceries!", body: "" }, save });
    rerender({ values: { title: "Groceries", body: "" }, save });
    await act(async () => vi.advanceTimersByTime(1000));
    await act(async () => result.current.flush());

    expect(save).not.toHaveBeenCalled();
  });

  it("never runs two saves at once, then sends the latest edit once", async () => {
    // The first save stays open until the test lets it finish.
    let finishFirst!: () => void;
    const save = vi
      .fn<Save>()
      .mockImplementationOnce(
        () => new Promise((resolve) => (finishFirst = () => resolve(SAVED))),
      )
      .mockResolvedValue(SAVED);
    const { rerender } = mount(save);

    rerender({ values: { title: "A", body: "" }, save });
    await act(async () => vi.advanceTimersByTime(1000));
    expect(save).toHaveBeenCalledTimes(1);

    rerender({ values: { title: "AB", body: "" }, save });
    await act(async () => vi.advanceTimersByTime(1000));
    rerender({ values: { title: "ABC", body: "" }, save });
    await act(async () => vi.advanceTimersByTime(1000));
    expect(save).toHaveBeenCalledTimes(1);

    await act(async () => finishFirst());
    expect(save).toHaveBeenCalledTimes(2);
    expect(save).toHaveBeenLastCalledWith({ title: "ABC", body: "" });

    await act(async () => vi.advanceTimersByTime(5000));
    expect(save).toHaveBeenCalledTimes(2);
  });

  it("reports saving, then saved, then idle after about 2s", async () => {
    let finish!: () => void;
    const save = vi.fn<Save>(
      () => new Promise((resolve) => (finish = () => resolve(SAVED))),
    );
    const { result, rerender } = mount(save);
    expect(result.current.status).toBe("idle");

    rerender({ values: { title: "Groceries", body: "" }, save });
    expect(result.current.status).toBe("idle");

    await act(async () => vi.advanceTimersByTime(1000));
    expect(result.current.status).toBe("saving");

    await act(async () => finish());
    expect(result.current.status).toBe("saved");

    await act(async () => vi.advanceTimersByTime(1999));
    expect(result.current.status).toBe("saved");
    await act(async () => vi.advanceTimersByTime(1));
    expect(result.current.status).toBe("idle");
  });

  it("saves when the tab is hidden, but not when it is shown again", async () => {
    const save = vi.fn<Save>().mockResolvedValue(SAVED);
    const { rerender } = mount(save);

    rerender({ values: { title: "Groceries", body: "" }, save });
    await act(async () => changeTab("visible"));
    expect(save).not.toHaveBeenCalled();

    await act(async () => changeTab("hidden"));
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith({ title: "Groceries", body: "" });
  });

  it("saves an unsaved edit when it unmounts mid-timer, once", async () => {
    const save = vi.fn<Save>().mockResolvedValue(SAVED);
    const { rerender, unmount } = mount(save);

    rerender({ values: { title: "Groceries", body: "" }, save });
    unmount();
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith({ title: "Groceries", body: "" });

    await vi.advanceTimersByTimeAsync(5000);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("saves nothing and leaves no timer behind when it unmounts untouched", () => {
    const save = vi.fn<Save>().mockResolvedValue(SAVED);
    const { unmount } = mount(save);

    unmount();

    expect(save).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("leaves no timer behind when a save finishes after it unmounted", async () => {
    let finish!: () => void;
    const save = vi.fn<Save>(
      () => new Promise((resolve) => (finish = () => resolve(SAVED))),
    );
    const { rerender, unmount } = mount(save);

    rerender({ values: { title: "Groceries", body: "" }, save });
    unmount();
    await act(async () => finish());

    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([
    ["returns a failure", () => Promise.resolve(FAILED)],
    ["throws", () => Promise.reject(new Error("network down"))],
  ])(
    "reports error when save %s, and sends the same values on the next flush",
    async (_case, fail) => {
      const save = vi
        .fn<Save>()
        .mockImplementationOnce(fail)
        .mockResolvedValue(SAVED);
      const { result, rerender } = mount(save);

      rerender({ values: { title: "Groceries", body: "" }, save });
      await act(async () => vi.advanceTimersByTime(1000));
      expect(result.current.status).toBe("error");

      // No retry timer: the values wait for the next edit or flush.
      await act(async () => vi.advanceTimersByTime(10_000));
      expect(save).toHaveBeenCalledTimes(1);
      expect(result.current.status).toBe("error");

      await act(async () => result.current.flush());
      expect(save).toHaveBeenCalledTimes(2);
      expect(save).toHaveBeenLastCalledWith({ title: "Groceries", body: "" });
      expect(result.current.status).toBe("saved");
    },
  );

  it("still sends an edit made during a save that then failed", async () => {
    let fail!: () => void;
    const save = vi
      .fn<Save>()
      .mockImplementationOnce(
        () => new Promise((resolve) => (fail = () => resolve(FAILED))),
      )
      .mockResolvedValue(SAVED);
    const { result, rerender } = mount(save);

    rerender({ values: { title: "A", body: "" }, save });
    await act(async () => vi.advanceTimersByTime(1000));
    rerender({ values: { title: "AB", body: "" }, save });
    await act(async () => vi.advanceTimersByTime(1000));

    await act(async () => fail());
    expect(save).toHaveBeenCalledTimes(2);
    expect(save).toHaveBeenLastCalledWith({ title: "AB", body: "" });
    expect(result.current.status).toBe("saved");
  });

  it("treats a save that throws before returning as a failed save and keeps saving", async () => {
    const save = vi
      .fn<Save>()
      .mockImplementationOnce(() => {
        throw new Error("no id yet");
      })
      .mockResolvedValue(SAVED);
    const { result, rerender } = mount(save);

    rerender({ values: { title: "Groceries", body: "" }, save });
    await act(async () => vi.advanceTimersByTime(1000));
    expect(result.current.status).toBe("error");

    await act(async () => result.current.flush());
    expect(save).toHaveBeenCalledTimes(2);
    expect(result.current.status).toBe("saved");
  });

  it("clears an error once the text is back to what was saved", async () => {
    const save = vi
      .fn<Save>()
      .mockResolvedValueOnce(FAILED)
      .mockResolvedValue(SAVED);
    const { result, rerender } = mount(save, { title: "Groceries", body: "" });

    rerender({ values: { title: "Groceries!", body: "" }, save });
    await act(async () => vi.advanceTimersByTime(1000));
    expect(result.current.status).toBe("error");

    rerender({ values: { title: "Groceries", body: "" }, save });
    await act(async () => vi.advanceTimersByTime(1000));
    expect(result.current.status).toBe("idle");
    expect(save).toHaveBeenCalledTimes(1);
  });

  // The dialog waits on flush() before it closes, to learn whether the last
  // edit was kept. It must answer, and it must never throw.
  describe("the result of flush()", () => {
    it("is true once the newest text is saved", async () => {
      const save = vi.fn<Save>().mockResolvedValue(SAVED);
      const { result, rerender } = mount(save);

      rerender({ values: { title: "Groceries", body: "" }, save });
      let kept: boolean | undefined;
      await act(async () => {
        kept = await result.current.flush();
      });

      expect(kept).toBe(true);
      expect(save).toHaveBeenCalledTimes(1);
    });

    it("is true at once when there is nothing unsaved", async () => {
      const save = vi.fn<Save>().mockResolvedValue(SAVED);
      const { result } = mount(save, { title: "Groceries", body: "" });

      let kept: boolean | undefined;
      await act(async () => {
        kept = await result.current.flush();
      });

      expect(kept).toBe(true);
      expect(save).not.toHaveBeenCalled();
    });

    it.each([
      ["returns a failure", () => Promise.resolve(FAILED)],
      ["throws", () => Promise.reject(new Error("network down"))],
      [
        "throws before it returns",
        () => {
          throw new Error("no id yet");
        },
      ],
    ])("is false, never a rejection, when the save %s", async (_c, fail) => {
      const save = vi.fn<Save>().mockImplementation(fail);
      const { result, rerender } = mount(save);

      rerender({ values: { title: "Groceries", body: "" }, save });
      let kept: boolean | undefined;
      await act(async () => {
        kept = await result.current.flush();
      });

      expect(kept).toBe(false);
      expect(result.current.status).toBe("error");
    });

    it("waits for the one more save when a save is already running", async () => {
      let finishFirst!: () => void;
      const save = vi
        .fn<Save>()
        .mockImplementationOnce(
          () => new Promise((resolve) => (finishFirst = () => resolve(SAVED))),
        )
        .mockResolvedValue(SAVED);
      const { result, rerender } = mount(save);
      rerender({ values: { title: "A", body: "" }, save });
      await act(async () => vi.advanceTimersByTime(1000));

      // Typed more, then closed, while the first save is on its way.
      rerender({ values: { title: "AB", body: "" }, save });
      let kept: boolean | undefined;
      const answer = result.current.flush().then((value) => (kept = value));
      await act(async () => {});
      expect(kept).toBeUndefined();

      await act(async () => finishFirst());
      await answer;

      expect(kept).toBe(true);
      expect(save).toHaveBeenCalledTimes(2);
      expect(save).toHaveBeenLastCalledWith({ title: "AB", body: "" });
    });

    it("is false when the running save is kept but the one more save fails", async () => {
      let finishFirst!: () => void;
      const save = vi
        .fn<Save>()
        .mockImplementationOnce(
          () => new Promise((resolve) => (finishFirst = () => resolve(SAVED))),
        )
        .mockResolvedValue(FAILED);
      const { result, rerender } = mount(save);
      rerender({ values: { title: "A", body: "" }, save });
      await act(async () => vi.advanceTimersByTime(1000));

      rerender({ values: { title: "AB", body: "" }, save });
      let kept: boolean | undefined;
      const answer = result.current.flush().then((value) => (kept = value));
      await act(async () => finishFirst());
      await answer;

      expect(kept).toBe(false);
    });

    it("is true after a running save when no text is newer, without saving again", async () => {
      let finishFirst!: () => void;
      const save = vi
        .fn<Save>()
        .mockImplementationOnce(
          () => new Promise((resolve) => (finishFirst = () => resolve(SAVED))),
        )
        .mockResolvedValue(SAVED);
      const { result, rerender } = mount(save);
      rerender({ values: { title: "A", body: "" }, save });
      await act(async () => vi.advanceTimersByTime(1000));

      let kept: boolean | undefined;
      const answer = result.current.flush().then((value) => (kept = value));
      await act(async () => finishFirst());
      await answer;

      expect(kept).toBe(true);
      expect(save).toHaveBeenCalledTimes(1);
    });

    it("answers every caller that is waiting", async () => {
      let finishFirst!: () => void;
      const save = vi
        .fn<Save>()
        .mockImplementationOnce(
          () => new Promise((resolve) => (finishFirst = () => resolve(SAVED))),
        )
        .mockResolvedValue(SAVED);
      const { result, rerender } = mount(save);
      rerender({ values: { title: "A", body: "" }, save });
      await act(async () => vi.advanceTimersByTime(1000));

      const first = result.current.flush();
      const second = result.current.flush();
      await act(async () => finishFirst());

      await expect(Promise.all([first, second])).resolves.toEqual([true, true]);
    });
  });

  it("keeps the same flush function across renders, so it is safe in effect dependencies", () => {
    const save = vi.fn<Save>().mockResolvedValue(SAVED);
    const { result, rerender } = mount(save);
    const first = result.current.flush;

    rerender({
      values: { title: "Groceries", body: "" },
      save: vi.fn<Save>().mockResolvedValue(SAVED),
    });

    expect(result.current.flush).toBe(first);
  });

  it("calls the newest save, so a caller need not memoize it", async () => {
    const staleSave = vi.fn<Save>().mockResolvedValue(SAVED);
    const newestSave = vi.fn<Save>().mockResolvedValue(SAVED);
    const { rerender } = mount(staleSave);
    const edited = { title: "Groceries", body: "" };

    rerender({ values: edited, save: staleSave });
    act(() => vi.advanceTimersByTime(600));
    rerender({ values: edited, save: newestSave });
    await act(async () => vi.advanceTimersByTime(400));

    expect(newestSave).toHaveBeenCalledTimes(1);
    expect(staleSave).not.toHaveBeenCalled();
  });

  it("sends nothing after a save when the edits made during it were undone", async () => {
    let finish!: () => void;
    const save = vi.fn<Save>(
      () => new Promise((resolve) => (finish = () => resolve(SAVED))),
    );
    const { rerender } = mount(save);

    rerender({ values: { title: "A", body: "" }, save });
    await act(async () => vi.advanceTimersByTime(1000));
    rerender({ values: { title: "AB", body: "" }, save });
    rerender({ values: { title: "A", body: "" }, save });
    await act(async () => vi.advanceTimersByTime(1000));

    await act(async () => finish());
    await act(async () => vi.advanceTimersByTime(5000));
    expect(save).toHaveBeenCalledTimes(1);
  });

  // Journey 10. The note changed in another tab, so every later save would be
  // rejected too. The editor stops sending, and Reload (a fresh editor) is the
  // only way back.
  describe("when the note changed elsewhere (a conflict)", () => {
    async function conflictedEditor() {
      const save = vi.fn<Save>().mockResolvedValue(CONFLICT);
      const editor = mount(save);
      editor.rerender({ values: { title: "A", body: "" }, save });
      await act(async () => vi.advanceTimersByTime(1000));
      return { save, ...editor };
    }

    it("shows the conflict and sends nothing more, however a later edit arrives", async () => {
      const { save, result, rerender } = await conflictedEditor();
      expect(result.current.status).toBe("conflict");
      expect(save).toHaveBeenCalledTimes(1);

      // Typing and its timer, a flush (blur and the dialog's close), and a
      // hidden tab all find the editor shut.
      rerender({ values: { title: "AB", body: "" }, save });
      await act(async () => vi.advanceTimersByTime(5000));
      await act(async () => result.current.flush());
      act(() => changeTab("hidden"));

      expect(save).toHaveBeenCalledTimes(1);
      expect(result.current.status).toBe("conflict");
    });

    it("sends nothing when it unmounts", async () => {
      const { save, rerender, unmount } = await conflictedEditor();

      rerender({ values: { title: "AB", body: "" }, save });
      unmount();
      await act(async () => vi.advanceTimersByTime(5000));

      expect(save).toHaveBeenCalledTimes(1);
    });

    it("drops the one more save that was waiting when the running save conflicts", async () => {
      let answer!: (result: typeof CONFLICT) => void;
      const save = vi
        .fn<Save>()
        .mockImplementationOnce(
          () => new Promise((resolve) => (answer = resolve)),
        )
        .mockResolvedValue(SAVED);
      const { result, rerender } = mount(save);

      rerender({ values: { title: "A", body: "" }, save });
      await act(async () => vi.advanceTimersByTime(1000));
      rerender({ values: { title: "AB", body: "" }, save });
      await act(async () => vi.advanceTimersByTime(1000));

      await act(async () => answer(CONFLICT));
      expect(save).toHaveBeenCalledTimes(1);
      expect(result.current.status).toBe("conflict");
    });

    it("lets a close through: flush() is true, also for a caller waiting on the save that conflicted", async () => {
      let answer!: (result: typeof CONFLICT) => void;
      const save = vi.fn<Save>(
        () => new Promise((resolve) => (answer = resolve)),
      );
      const { result, rerender } = mount(save);

      rerender({ values: { title: "A", body: "" }, save });
      await act(async () => vi.advanceTimersByTime(1000));
      let closing: boolean | undefined;
      const waiting = result.current.flush().then((kept) => (closing = kept));

      await act(async () => answer(CONFLICT));
      await act(async () => {
        await waiting;
      });
      expect(closing).toBe(true);

      await act(async () => {
        expect(await result.current.flush()).toBe(true);
      });
    });
  });
});
