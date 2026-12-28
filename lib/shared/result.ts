// What a Server Action returns instead of throwing, so the caller can show the
// failure. Later tickets add error kinds as they need them.
export type ActionError =
  | { kind: "validation"; message: string }
  | { kind: "not_found"; message: string }
  // The Note exists and is the Owner's, but changed since the caller read it.
  | { kind: "conflict"; message: string };

export type ActionResult<T> =
  { ok: true; data: T } | { ok: false; error: ActionError };
