"use client";

import { Toaster as Sonner, type ToasterProps } from "sonner";

// shadcn's Sonner wrapper, minus its `next-themes` hook: this app has no theme
// provider and follows the system setting (`prefers-color-scheme`, see
// globals.css), which is exactly what sonner's "system" theme does by itself.
function Toaster({ ...props }: ToasterProps) {
  return (
    <Sonner
      theme="system"
      className="toaster group"
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
          "--border-radius": "var(--radius)",
        } as React.CSSProperties
      }
      {...props}
    />
  );
}

export { Toaster };
