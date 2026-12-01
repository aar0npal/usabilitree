// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { installTranslateDomGuard } from "@/lib/translate-dom-guard";
import TestPreviewPage from "./preview-tree-test";

const push = vi.hoisted(() => vi.fn());

vi.mock("@/env", () => ({ env: {} }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@sentry/react", () => ({ captureException: vi.fn() }));
vi.mock("@/lib/treetest/actions", () => ({
  loadTestPageData: async () => ({
    welcomeMessage: "Welcome to the study",
    customText: { instructions: "Read each task", startTest: "Start Test", nextButton: "Next" },
  }),
}));

const SPANISH: Record<string, string> = {
  "Welcome to the study": "Bienvenido al estudio",
  "Read each task": "Lee cada tarea",
  Next: "Próximo",
  "Start Test": "Iniciar prueba",
};

// What Google Translate does: swap each text node for <font><font>translated</font></font>.
function translate(root: HTMLElement) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const texts: Text[] = [];
  while (walker.nextNode()) {
    const text = walker.currentNode as Text;
    if (text.parentElement?.tagName !== "FONT") texts.push(text);
  }
  for (const text of texts) {
    const outer = document.createElement("font");
    const inner = document.createElement("font");
    inner.textContent = SPANISH[text.data] ?? text.data;
    outer.append(inner);
    text.replaceWith(outer);
  }
}

describe("TestPreviewPage under page translation", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeAll(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    installTranslateDomGuard();
  });

  beforeEach(() => {
    // Fake every clock, so a countdown driven by setInterval or Date would show up in the tests too
    vi.useFakeTimers({
      toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"],
    });
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.useRealTimers();
    push.mockClear();
  });

  it("moves from Next to Start Test without a stale label", async () => {
    await act(async () => root.render(<TestPreviewPage params={{ id: "study-1" }} />));
    const button = () => container.querySelector("button")!;
    expect(button().textContent).toBe("Next");

    translate(container);
    await act(async () => button().click());
    translate(container);
    expect(button().textContent).toBe("Iniciar prueba");

    await act(async () => vi.advanceTimersByTime(5000));
    await act(async () => button().click());
    expect(push).toHaveBeenCalledWith("/treetest/preview/study-1/tasks");
  });

  it("leaves the Start Test button alone during the countdown", async () => {
    await act(async () => root.render(<TestPreviewPage params={{ id: "study-1" }} />));
    await act(async () => container.querySelector("button")!.click());

    // Every change inside the button makes a page translator re-translate it, which flickers
    const changes: MutationRecord[] = [];
    const observer = new MutationObserver((records) => changes.push(...records));
    observer.observe(container.querySelector("button")!, {
      subtree: true,
      childList: true,
      attributes: true,
      characterData: true,
    });
    await act(async () => vi.advanceTimersByTime(4900));
    await Promise.resolve();
    expect(changes).toHaveLength(0);

    await act(async () => vi.advanceTimersByTime(100));
    observer.disconnect();
    expect(container.querySelector("button")!.disabled).toBe(false);
  });
});
