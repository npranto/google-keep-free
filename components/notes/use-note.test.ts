// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useNote } from "./use-note";

const ID = "0b6f8f64-6d4e-4d7a-9a0e-3f6f7a1f2a11";
const OTHER_ID = "5c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f";
const NOTE = {
  id: ID,
  title: "Groceries",
  body: "Milk",
  version: 3,
  pinned: false,
};

// fetch is the system boundary: replacing it keeps the tests offline.
const fetchMock = vi.fn();

beforeEach(() => vi.stubGlobal("fetch", fetchMock));
afterEach(() => {
  cleanup();
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

// A response the test settles by hand, to put two requests in flight at once.
function deferred() {
  let resolve!: (response: Response) => void;
  const promise = new Promise<Response>((r) => (resolve = r));
  return { promise, resolve };
}

describe("useNote", () => {
  it("is loading, then ready with the full Note", async () => {
    fetchMock.mockResolvedValue(json(NOTE));
    const { result } = renderHook(() => useNote(ID));

    expect(result.current.state).toEqual({ status: "loading" });
    await waitFor(() =>
      expect(result.current.state).toEqual({ status: "ready", note: NOTE }),
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe(`/api/notes/${ID}`);
  });

  it("is not_found on a 404", async () => {
    fetchMock.mockResolvedValue(json({ error: "not_found" }, 404));
    const { result } = renderHook(() => useNote(ID));

    await waitFor(() =>
      expect(result.current.state).toEqual({ status: "not_found" }),
    );
  });

  it.each([
    ["a 500", () => Promise.resolve(json({}, 500))],
    // The signed-out redirect arrives as HTML with a 200, not as JSON.
    [
      "an HTML page",
      () => Promise.resolve(new Response("<html></html>", { status: 200 })),
    ],
    ["JSON of the wrong shape", () => Promise.resolve(json({ title: 1 }))],
    // An answer from before `pinned` existed must not open with a guessed pin.
    [
      "JSON without pinned",
      () =>
        Promise.resolve(
          json({ id: NOTE.id, title: NOTE.title, body: NOTE.body, version: 3 }),
        ),
    ],
    [
      "JSON with pinned of the wrong type",
      () => Promise.resolve(json({ ...NOTE, pinned: "yes" })),
    ],
    ["a network failure", () => Promise.reject(new TypeError("offline"))],
  ])("is error on %s", async (_name, answer) => {
    fetchMock.mockImplementation(answer);
    const { result } = renderHook(() => useNote(ID));

    await waitFor(() =>
      expect(result.current.state).toEqual({ status: "error" }),
    );
  });

  // Decision 6: one dialog for every state of a Note. Today the answer carries
  // no state at all; ticket 07 will add one for its read-only variant. Until it
  // does, a state in the answer must not reach the editor.
  it("passes on only the Note's own fields, so any state opens the same", async () => {
    fetchMock.mockResolvedValue(json({ ...NOTE, state: "archived" }));
    const { result } = renderHook(() => useNote(ID));

    await waitFor(() => expect(result.current.state.status).toBe("ready"));
    expect(result.current.state).toEqual({ status: "ready", note: NOTE });
  });

  it("goes back to loading on retry, then shows the Note", async () => {
    fetchMock.mockResolvedValueOnce(json({}, 500));
    const { result } = renderHook(() => useNote(ID));
    await waitFor(() => expect(result.current.state.status).toBe("error"));

    fetchMock.mockResolvedValueOnce(json(NOTE));
    act(() => result.current.retry());

    expect(result.current.state).toEqual({ status: "loading" });
    await waitFor(() =>
      expect(result.current.state).toEqual({ status: "ready", note: NOTE }),
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  // The id comes from the URL, so anyone can put anything there. Only a UUID
  // can be a Note, and nothing else may reach the fetch path.
  it.each(["../../x", "..%2F..%2Fx", "abc", "", `${ID}/extra`])(
    "is not_found without any request for the id %j",
    (id) => {
      const { result } = renderHook(() => useNote(id));

      expect(result.current.state).toEqual({ status: "not_found" });
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it("ignores a late answer for an earlier id", async () => {
    const first = deferred();
    fetchMock.mockReturnValueOnce(first.promise);
    const { result, rerender } = renderHook(({ id }) => useNote(id), {
      initialProps: { id: ID },
    });

    fetchMock.mockResolvedValueOnce(json({ ...NOTE, id: OTHER_ID }));
    rerender({ id: OTHER_ID });
    await waitFor(() =>
      expect(result.current.state).toEqual({
        status: "ready",
        note: { ...NOTE, id: OTHER_ID },
      }),
    );

    // The first request answers after the second one did.
    await act(async () => first.resolve(json(NOTE)));

    expect(result.current.state).toEqual({
      status: "ready",
      note: { ...NOTE, id: OTHER_ID },
    });
  });

  it("is loading again as soon as the id changes", async () => {
    fetchMock.mockResolvedValueOnce(json(NOTE));
    const { result, rerender } = renderHook(({ id }) => useNote(id), {
      initialProps: { id: ID },
    });
    await waitFor(() => expect(result.current.state.status).toBe("ready"));

    fetchMock.mockReturnValueOnce(deferred().promise);
    rerender({ id: OTHER_ID });

    // Never the old Note under the new id, not even for one render.
    expect(result.current.state).toEqual({ status: "loading" });
  });

  it("cancels the request when it goes away", () => {
    fetchMock.mockReturnValue(deferred().promise);
    const { unmount } = renderHook(() => useNote(ID));
    const { signal } = fetchMock.mock.calls[0][1] as RequestInit;

    unmount();

    expect(signal?.aborted).toBe(true);
  });
});
