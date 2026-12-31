import { useCallback, useEffect, useState } from "react";
import { z } from "zod";

// What GET /api/notes/[id] answers with. The answer is checked, not trusted: a
// signed-out visitor gets the sign-in page as HTML, and a Note with the wrong
// shape must never reach the editor.
const noteSchema = z.object({
  id: z.string(),
  title: z.string(),
  body: z.string(),
  version: z.int32().positive(),
  pinned: z.boolean(),
});

export type FullNote = z.infer<typeof noteSchema>;

export type NoteState =
  | { status: "loading" }
  | { status: "ready"; note: FullNote }
  | { status: "not_found" }
  | { status: "error" };

type Settled = Exclude<NoteState, { status: "loading" }>;

const LOADING: NoteState = { status: "loading" };
const NOT_FOUND: Settled = { status: "not_found" };
const ERROR: Settled = { status: "error" };

async function load(id: string, signal: AbortSignal): Promise<Settled> {
  try {
    const response = await fetch(`/api/notes/${encodeURIComponent(id)}`, {
      signal,
    });
    if (response.status === 404) return NOT_FOUND;
    if (!response.ok) return ERROR;

    const note = noteSchema.safeParse(await response.json());
    return note.success ? { status: "ready", note: note.data } : ERROR;
  } catch {
    // A network failure, an answer that is not JSON, or our own abort.
    return ERROR;
  }
}

// Fetches one Note in full for the editor. The editor mounts only on "ready",
// because useAutosave takes its "last saved" baseline from the text it mounts
// with: mounting on less than the whole Note could let a later save overwrite
// the real body.
//
// The id comes from the URL, so it is untrusted. Only a UUID can be a Note, so
// anything else is "not found" without a request, and nothing else reaches the
// fetch path. An answer belongs to the id and the try that asked for it: when
// either changes the state is "loading" again at once, and a late answer for an
// earlier id is dropped, so one Note is never shown under another's URL.
export function useNote(id: string): { state: NoteState; retry: () => void } {
  const [attempt, setAttempt] = useState(0);
  const [answer, setAnswer] = useState<{
    id: string;
    attempt: number;
    state: Settled;
  } | null>(null);
  const couldBeANote = z.uuid().safeParse(id).success;

  useEffect(() => {
    if (!couldBeANote) return;

    const controller = new AbortController();
    load(id, controller.signal).then((state) => {
      if (!controller.signal.aborted) setAnswer({ id, attempt, state });
    });
    return () => controller.abort();
  }, [id, attempt, couldBeANote]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  if (!couldBeANote) return { state: NOT_FOUND, retry };
  const isForThisAsk = answer?.id === id && answer.attempt === attempt;
  return { state: isForThisAsk ? answer.state : LOADING, retry };
}
