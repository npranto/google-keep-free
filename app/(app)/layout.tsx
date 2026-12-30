import { Suspense, type ReactNode } from "react";

import { NoteEditorDialog } from "@/components/notes/NoteEditorDialog";
import { AppShell } from "@/components/shell/AppShell";
import { Toaster } from "@/components/ui/sonner";
import { getOwnerId } from "@/lib/auth/current-owner";

// Auth guard for everything under (app). Layouts do not re-run on client
// navigation, so every Server Action still calls getOwnerId() itself. The Note
// dialog is mounted here, above every view, so each view gets it with no wiring
// and no grid change can unmount it. Suspense is for its useSearchParams. The one
// Toaster is here too: any view's failed toggle can toast with no wiring.
export default async function AppLayout({ children }: { children: ReactNode }) {
  await getOwnerId();
  return (
    <>
      <AppShell>{children}</AppShell>
      <Suspense>
        <NoteEditorDialog />
      </Suspense>
      <Toaster />
    </>
  );
}
