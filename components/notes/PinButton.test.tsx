// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

// The server action reaches the database; this test only needs its answer.
const { pinNote } = vi.hoisted(() => ({ pinNote: vi.fn() }));
vi.mock("@/lib/notes/actions", () => ({ pinNote }));

// The toast is drawn by <Toaster />, mounted in the (app) layout, so it is not
// in this tree. What matters here is what the button asks it to say.
const { toastError } = vi.hoisted(() => ({ toastError: vi.fn() }));
vi.mock("sonner", () => ({ toast: { error: toastError } }));

import { PinButton } from "./PinButton";

const ID = "0b6f8f64-6d4e-4d7a-9a0e-3f6f7a1f2a11";
const FAILURE_TOAST =
  "Oops! I couldn't update note at the moment. Please try again.";

afterEach(() => {
  cleanup();
  pinNote.mockReset();
  toastError.mockReset();
});

const button = () => screen.getByRole("button", { name: "Pin note" });

// A reply the test sends itself. Never leave one unsettled: React runs every
// async transition as one group, so a call that never returns would also hold
// back the icon's rollback in whatever test runs next.
function pendingReply() {
  let send!: (reply: unknown) => void;
  const reply = new Promise((resolve) => (send = resolve));
  return { reply, send };
}

describe("PinButton", () => {
  it("is a toggle named 'Pin note' that says whether the Note is pinned", () => {
    const { rerender } = render(<PinButton id={ID} pinned={false} />);
    expect(button().getAttribute("aria-pressed")).toBe("false");

    rerender(<PinButton id={ID} pinned />);
    expect(button().getAttribute("aria-pressed")).toBe("true");
  });

  it("shows pinned as a filled icon and unpinned as an outline", () => {
    const { rerender } = render(<PinButton id={ID} pinned={false} />);
    const icon = () => button().querySelector("svg")!;
    expect(icon().classList.contains("fill-current")).toBe(false);

    rerender(<PinButton id={ID} pinned />);
    expect(icon().classList.contains("fill-current")).toBe(true);
  });

  it("asks for the opposite state and flips at once, before the server replies", async () => {
    const { reply, send } = pendingReply();
    pinNote.mockReturnValue(reply);
    render(<PinButton id={ID} pinned={false} />);

    await act(async () => button().click());

    expect(pinNote).toHaveBeenCalledWith({ id: ID, pinned: true });
    expect(button().getAttribute("aria-pressed")).toBe("true");
    await act(async () => send({ ok: true, data: { id: ID, pinned: true } }));
  });

  it("asks to unpin when the Note is pinned", async () => {
    const { reply, send } = pendingReply();
    pinNote.mockReturnValue(reply);
    render(<PinButton id={ID} pinned />);

    await act(async () => button().click());

    expect(pinNote).toHaveBeenCalledWith({ id: ID, pinned: false });
    expect(button().getAttribute("aria-pressed")).toBe("false");
    await act(async () => send({ ok: true, data: { id: ID, pinned: false } }));
  });

  it("keeps the icon and says nothing when the server accepts", async () => {
    pinNote.mockResolvedValue({ ok: true, data: { id: ID, pinned: true } });
    // The page re-renders with the new value once the server has replied.
    const { rerender } = render(<PinButton id={ID} pinned={false} />);

    await act(async () => button().click());
    rerender(<PinButton id={ID} pinned />);

    expect(button().getAttribute("aria-pressed")).toBe("true");
    expect(toastError).not.toHaveBeenCalled();
  });

  describe("onPinned", () => {
    it("reports the value the server accepted, so a holder of the Note can keep it", async () => {
      pinNote.mockResolvedValue({ ok: true, data: { id: ID, pinned: true } });
      const onPinned = vi.fn();
      render(<PinButton id={ID} pinned={false} onPinned={onPinned} />);

      await act(async () => button().click());

      expect(onPinned).toHaveBeenCalledTimes(1);
      expect(onPinned).toHaveBeenCalledWith(true);
    });

    it.each([
      [
        "a refusal",
        () =>
          Promise.resolve({
            ok: false,
            error: { kind: "not_found", message: "x" },
          }),
      ],
      ["a failed call", () => Promise.reject(new TypeError("offline"))],
    ])("reports nothing after %s", async (_name, answer) => {
      pinNote.mockImplementation(answer);
      const onPinned = vi.fn();
      render(<PinButton id={ID} pinned={false} onPinned={onPinned} />);

      await act(async () => button().click());

      expect(onPinned).not.toHaveBeenCalled();
    });
  });

  // Pinning moves the card to the other group, so React builds a new button and
  // throws the pressed one away, and focus would fall to the page. A remount is
  // simulated with a new key, the way the grid's second list does it.
  describe("focus after the card moves", () => {
    const moved = (props: { pinned: boolean; restoreFocus?: boolean }) => (
      <PinButton key="moved" id={ID} {...props} />
    );

    it("goes to the new button for the Note that was pinned", async () => {
      const { reply, send } = pendingReply();
      pinNote.mockReturnValue(reply);
      const { rerender } = render(
        <PinButton key="before" id={ID} pinned={false} restoreFocus />,
      );

      await act(async () => button().click());
      // The server's reply ends the transition and brings the new page in one
      // commit, so the old button is gone before it could notice the end.
      await act(async () => {
        send({ ok: true, data: { id: ID, pinned: true } });
        rerender(moved({ pinned: true, restoreFocus: true }));
      });

      expect(document.activeElement).toBe(button());
    });

    it("does not go to a button that opted out, such as the editor's", async () => {
      pinNote.mockResolvedValue({ ok: true, data: { id: ID, pinned: true } });
      const { rerender } = render(
        <PinButton key="before" id={ID} pinned={false} />,
      );

      await act(async () => button().click());
      rerender(moved({ pinned: true }));

      expect(document.activeElement).toBe(document.body);
    });

    it("is not left waiting after a rejection, for a later button to pick up", async () => {
      pinNote.mockResolvedValue({
        ok: false,
        error: { kind: "not_found", message: "x" },
      });
      const { rerender } = render(
        <PinButton key="before" id={ID} pinned={false} restoreFocus />,
      );

      await act(async () => button().click());
      rerender(moved({ pinned: false, restoreFocus: true }));

      expect(document.activeElement).toBe(document.body);
    });

    it("stays on a button that did not move, and is not left waiting either", async () => {
      pinNote.mockResolvedValue({ ok: true, data: { id: ID, pinned: true } });
      const { rerender } = render(
        <PinButton key="same" id={ID} pinned={false} restoreFocus />,
      );

      await act(async () => button().click());
      rerender(<PinButton key="same" id={ID} pinned restoreFocus />);
      expect(document.activeElement).toBe(button());

      // A later remount, for example after a trip to another view, must not
      // find a request for focus from a pin that was settled long ago.
      button().blur();
      rerender(moved({ pinned: true, restoreFocus: true }));
      expect(document.activeElement).toBe(document.body);
    });

    it("leaves focus where the Owner moved it while the pin was on its way", async () => {
      const { reply, send } = pendingReply();
      pinNote.mockReturnValue(reply);
      const withSearch = (key: string, pinned: boolean) => (
        <>
          <input aria-label="Search" />
          <PinButton key={key} id={ID} pinned={pinned} restoreFocus />
        </>
      );
      const { rerender } = render(withSearch("before", false));

      await act(async () => button().click());
      // The Owner tabs on, before the server has replied.
      screen.getByLabelText("Search").focus();
      await act(async () => {
        send({ ok: true, data: { id: ID, pinned: true } });
        rerender(withSearch("moved", true));
      });

      expect(document.activeElement).toBe(screen.getByLabelText("Search"));
    });

    it("keeps a later pin's request when an earlier pin is refused", async () => {
      const OTHER = "5d0c1e2a-7b3f-4c8e-9a41-2f6e8b9d0c37";
      const first = pendingReply();
      const second = pendingReply();
      pinNote.mockImplementation(({ id }: { id: string }) =>
        id === OTHER ? first.reply : second.reply,
      );
      const both = (key: string, pinned: boolean) => (
        <>
          <PinButton key="other" id={OTHER} pinned={false} restoreFocus />
          <PinButton key={key} id={ID} pinned={pinned} restoreFocus />
        </>
      );
      const { rerender } = render(both("before", false));
      const buttons = () => screen.getAllByRole("button", { name: "Pin note" });

      // Pin one Note, then another before the first has replied.
      await act(async () => buttons()[0].click());
      await act(async () => buttons()[1].click());
      // The first is refused. The second goes through and its card moves.
      await act(async () =>
        first.send({ ok: false, error: { kind: "not_found", message: "x" } }),
      );
      await act(async () => {
        second.send({ ok: true, data: { id: ID, pinned: true } });
        rerender(both("moved", true));
      });

      expect(document.activeElement).toBe(buttons()[1]);
    });
  });

  describe("when the server rejects the pin", () => {
    it.each([
      [
        "a not_found answer, whatever message it carries",
        () =>
          Promise.resolve({
            ok: false,
            error: { kind: "not_found", message: "raw server text" },
          }),
      ],
      ["a thrown error", () => Promise.reject(new Error("network down"))],
    ])(
      "puts the icon back and shows the toast, for %s",
      async (_case, fail) => {
        pinNote.mockImplementation(fail);
        render(<PinButton id={ID} pinned={false} />);

        await act(async () => button().click());

        expect(button().getAttribute("aria-pressed")).toBe("false");
        expect(toastError).toHaveBeenCalledTimes(1);
        // The text is authored here, never taken from the server.
        expect(toastError).toHaveBeenCalledWith(FAILURE_TOAST);
      },
    );

    it("puts an unpin back to pinned", async () => {
      pinNote.mockResolvedValue({
        ok: false,
        error: { kind: "not_found", message: "x" },
      });
      render(<PinButton id={ID} pinned />);

      await act(async () => button().click());

      expect(button().getAttribute("aria-pressed")).toBe("true");
      expect(toastError).toHaveBeenCalledWith(FAILURE_TOAST);
    });
  });
});
