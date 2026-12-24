import { beforeEach, describe, expect, it, vi } from "vitest";

const { authMock, redirectMock } = vi.hoisted(() => ({
  authMock: vi.fn(),
  // Next's redirect() throws to unwind the render; mirror that.
  redirectMock: vi.fn((path: string) => {
    throw new Error(`NEXT_REDIRECT:${path}`);
  }),
}));

vi.mock("@clerk/nextjs/server", () => ({ auth: authMock }));
vi.mock("next/navigation", () => ({ redirect: redirectMock }));
// The dialog is client code that reaches the database through its save action.
// This test only needs to know it is mounted, not what it does.
vi.mock("@/components/notes/NoteEditorDialog", () => ({
  NoteEditorDialog: () => null,
}));

import { NoteEditorDialog } from "@/components/notes/NoteEditorDialog";
import { AppShell } from "@/components/shell/AppShell";

import AppLayout from "./layout";

beforeEach(() => {
  authMock.mockReset();
  redirectMock.mockClear();
});

describe("(app) layout guard", () => {
  it("redirects a signed-out visitor to /sign-in", async () => {
    authMock.mockResolvedValue({ userId: null });
    await expect(AppLayout({ children: "page" })).rejects.toThrow(
      "NEXT_REDIRECT:/sign-in",
    );
  });

  it("wraps the page in AppShell for a signed-in Owner", async () => {
    authMock.mockResolvedValue({ userId: "user_123" });
    const result = await AppLayout({ children: "page" });
    const [shell] = result.props.children;
    expect(shell.type).toBe(AppShell);
    expect(shell.props.children).toBe("page");
    expect(redirectMock).not.toHaveBeenCalled();
  });

  it("mounts the Note dialog beside the shell, not inside a page", async () => {
    authMock.mockResolvedValue({ userId: "user_123" });
    const result = await AppLayout({ children: "page" });
    const [, suspense] = result.props.children;
    expect(suspense.props.children.type).toBe(NoteEditorDialog);
  });
});
