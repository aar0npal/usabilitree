"use client";

import posthog from "posthog-js";
import { installTranslateDomGuard, type GuardedMethod } from "@/lib/translate-dom-guard";

// Report each kind of guarded call once per page load: enough to see how often page
// translators trip React, without flooding PostHog from a page that trips it constantly.
const reported = new Set<GuardedMethod>();

function report(method: GuardedMethod) {
  if (reported.has(method)) return;
  reported.add(method);
  const html = document.documentElement;
  posthog.capture("translate_guard_triggered", {
    method,
    // Google Translate marks the page with these classes and sets lang to the target language
    page_translated:
      html.classList.contains("translated-ltr") || html.classList.contains("translated-rtl"),
    page_lang: html.lang,
  });
}

// Install at module load so the guard is in place before React's first DOM update.
if (typeof window !== "undefined") installTranslateDomGuard(Node.prototype, report);

export function TranslateDomGuard() {
  return null;
}
