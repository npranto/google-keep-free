import { Suspense, type ReactNode } from "react";

import { NoteEditorDialog } from "@/components/notes/NoteEditorDialog";
import { AppShell } from "@/components/shell/AppShell";
import { getOwnerId } from "@/lib/auth/current-owner";

// Auth guard for everything under (app). Layouts do not re-run on client
// navigation, so every Server Action still calls getOwnerId() itself. The Note
// dialog is mounted here, above every view, so each view gets it with no wiring
// and no grid change can unmount it. Suspense is for its useSearchParams.
export default async function AppLayout({ children }: { children: ReactNode }) {
  await getOwnerId();
  return (
    <>
      <AppShell>{children}</AppShell>
      <Suspense>
        <NoteEditorDialog />
      </Suspense>
    </>
  );
}
