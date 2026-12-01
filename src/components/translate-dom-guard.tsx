"use client";

import { installTranslateDomGuard } from "@/lib/translate-dom-guard";

// Install at module load so the guard is in place before React's first DOM update.
if (typeof window !== "undefined") installTranslateDomGuard();

export function TranslateDomGuard() {
  return null;
}
