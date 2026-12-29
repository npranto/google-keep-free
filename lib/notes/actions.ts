"use server";

import { and, eq, ne, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";

import { getOwnerId } from "@/lib/auth/current-owner";
import { db } from "@/lib/db";
import { notes } from "@/lib/db/schema";
import type { ActionResult } from "@/lib/shared/result";

import {
  createNoteSchema,
  pinNoteSchema,
  updateNoteSchema,
} from "./validation";

export async function createNote(
  input: unknown,
): Promise<ActionResult<{ id: string; version: number }>> {
  const parsed = createNoteSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: { kind: "validation", message: parsed.error.issues[0].message },
    };
  }

  // The Owner comes from the session, never from the input (ADR 0002).
  // getOwnerId redirects by throwing, so it must not be wrapped in a try/catch.
  const ownerId = await getOwnerId();

  const [note] = await db
    .insert(notes)
    .values({ ...parsed.data, ownerId })
    .returning({ id: notes.id, version: notes.version });

  revalidatePath("/");
  return { ok: true, data: note };
}

// The Notes an Owner may still edit: theirs, and not Trashed (read-only).
// updateNote's write and its follow-up read both start from this, so the read
// can never answer for a Note the write was not allowed to touch. That is what
// keeps "conflict" from revealing that another Owner's or a Trashed Note exists.
const editableBy = (id: string, ownerId: string) =>
  and(eq(notes.id, id), eq(notes.ownerId, ownerId), ne(notes.state, "trashed"));

// Saves one version of a Note's title and body. Debounce and queueing live in
// the client hook, so this stays a plain "save this version" call. One atomic
// statement is the whole concurrency check: it matches only if the Note is
// editable by the Owner and still at the version the client read. Zero rows
// then has two meanings, told apart by one follow-up read of the same editable
// Note: it exists, so the version was stale ("conflict"), or it does not, so the
// id is missing, another Owner's or Trashed ("not_found"). The last three are
// answered the same on purpose, so the answer reveals nothing about which.
// Known limit: a save that was applied but whose response was lost is retried
// with the old version, and so reads as "conflict" (there is no idempotency token).
export async function updateNote(
  input: unknown,
): Promise<ActionResult<{ id: string; version: number }>> {
  const parsed = updateNoteSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: { kind: "validation", message: parsed.error.issues[0].message },
    };
  }

  // The Owner comes from the session, never from the input (ADR 0002).
  // getOwnerId redirects by throwing, so it must not be wrapped in a try/catch.
  const ownerId = await getOwnerId();
  const { id, title, body, version } = parsed.data;

  const [note] = await db
    .update(notes)
    .set({
      title,
      body,
      version: sql`${notes.version} + 1`,
      updatedAt: sql`now()`,
    })
    .where(and(editableBy(id, ownerId), eq(notes.version, version)))
    .returning({ id: notes.id, version: notes.version });

  if (!note) {
    // The Note is there and editable, so only its version can have failed. This
    // read is not part of the write's atomicity: it only explains a loss the
    // write already decided, and either answer is safe if the Note changes
    // again in between.
    const [stillThere] = await db
      .select({ id: notes.id })
      .from(notes)
      .where(editableBy(id, ownerId))
      .limit(1);

    if (stillThere) {
      return {
        ok: false,
        error: { kind: "conflict", message: "This note changed elsewhere" },
      };
    }
    return {
      ok: false,
      error: { kind: "not_found", message: "This note could not be saved" },
    };
  }

  revalidatePath("/");
  return { ok: true, data: note };
}

// Sets whether an Active Note is pinned to the value asked for. It sets, never
// flips, so a retry or a double click ends in the same state. Pinning only
// applies to an Active Note the Owner owns (CONTEXT.md), and that is part of the
// one statement. Zero rows therefore means a missing id, another Owner's Note or
// a Note that is not Active, and all three are answered the same on purpose, so
// the answer reveals nothing about which. No `version` check: a toggle does not
// race with edits to the text. updated_at is bumped, so the Note sorts first
// within its group (a repeat of the same call bumps it again).
export async function pinNote(
  input: unknown,
): Promise<ActionResult<{ id: string; pinned: boolean }>> {
  const parsed = pinNoteSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: { kind: "validation", message: parsed.error.issues[0].message },
    };
  }

  // The Owner comes from the session, never from the input (ADR 0002).
  // getOwnerId redirects by throwing, so it must not be wrapped in a try/catch.
  const ownerId = await getOwnerId();
  const { id, pinned } = parsed.data;

  const [note] = await db
    .update(notes)
    .set({ pinned, updatedAt: sql`now()` })
    .where(
      and(
        eq(notes.id, id),
        eq(notes.ownerId, ownerId),
        eq(notes.state, "active"),
      ),
    )
    .returning({ id: notes.id, pinned: notes.pinned });

  if (!note) {
    return {
      ok: false,
      error: { kind: "not_found", message: "This note could not be pinned" },
    };
  }

  revalidatePath("/");
  return { ok: true, data: note };
}
