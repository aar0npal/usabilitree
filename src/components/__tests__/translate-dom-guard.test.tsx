// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
// Importing the module installs the guard on jsdom's Node.prototype
import "../translate-dom-guard";

const capture = vi.hoisted(() => vi.fn());
vi.mock("posthog-js", () => ({ default: { capture } }));

function removeStaleChild() {
  const parent = document.createElement("button");
  const label = document.createTextNode("Next");
  parent.append(label);
  // What a page translator does: the label leaves the button, a <font> takes its place
  label.replaceWith(document.createElement("font"));
  parent.removeChild(label);
}

describe("TranslateDomGuard", () => {
  it("reports each guarded method to PostHog once per page load", () => {
    document.documentElement.classList.add("translated-ltr");
    document.documentElement.lang = "es";

    removeStaleChild();
    removeStaleChild();

    expect(capture).toHaveBeenCalledOnce();
    expect(capture).toHaveBeenCalledWith("translate_guard_triggered", {
      method: "removeChild",
      page_translated: true,
      page_lang: "es",
    });
  });
});
