import { Children, isValidElement, type ReactNode } from "react";
import { describe, expect, it } from "vitest";
import TreeDesktop from "./examples/usabilitree-tree-editor";
import TreePhone from "./examples/usabilitree-tree-editor-phone";
import TasksDesktop from "./examples/usabilitree-tasks-editor";
import TasksPhone from "./examples/usabilitree-tasks-editor-phone";
import {
  EDITOR_DEMO_ACTION_MS,
  EDITOR_DEMO_LOOP_MS,
  EDITOR_DEMO_RESET_MS,
  EDITOR_DEMO_SPEED,
} from "./editor-demo-timing";
import type { Act, Point } from "./kit";

const cases = [
  ["tree desktop", TreeDesktop, false],
  ["tree phone", TreePhone, true],
  ["tasks desktop", TasksDesktop, false],
  ["tasks phone", TasksPhone, true],
] as const;

describe("short onboarding stories", () => {
  it.each(cases)(
    "%s finishes before the reset and keeps a complete poster",
    async (_, Demo, phone) => {
      const scene = Demo();
      expect(scene.props.loopMs).toBe(EDITOR_DEMO_LOOP_MS);
      expect(scene.props.speed).toBe(EDITOR_DEMO_SPEED);
      // The story itself (fade excluded) plays for 5s of real time
      expect((EDITOR_DEMO_LOOP_MS - EDITOR_DEMO_RESET_MS) / EDITOR_DEMO_SPEED).toBeCloseTo(
        EDITOR_DEMO_ACTION_MS
      );
      expect(scene.props.poster.name || scene.props.poster.desc).toMatch(/Renew a permit|check-up/);
      for (const layout of ["wide", "compact"] as const) {
        let elapsed = 0;
        const state = { ...scene.props.initial };
        let position: Point = { x: 0, y: 0 };
        const apply: Act<typeof state>["put"] = (patch) =>
          Object.assign(state, typeof patch === "function" ? patch(state) : patch);
        const actor = {
          layout,
          put: apply,
          mark() {},
          wait: async (ms: number) => {
            elapsed += ms;
          },
          move: async (_to: unknown, opts?: { duration?: number }) => {
            elapsed += opts?.duration ?? 650;
          },
          click: async () => {
            elapsed += phone ? 240 : 100;
          },
          type: async (key: string, text: string, opts: { interval: number }) => {
            elapsed += (text.length + 1) * opts.interval * 1.3;
            apply({ [key]: text });
          },
          rect: () => ({ x: 100, y: 100, width: 200, height: 60 }),
          center: () => position,
          drag: async (
            end: Point,
            onMove: (at: Point, from: Point, t: number) => void,
            opts: { duration: number }
          ) => {
            elapsed += (phone ? 310 : 130) + opts.duration;
            onMove(end, position, 1);
            position = end;
          },
        };
        await scene.props.script(actor);
        expect(elapsed).toBeLessThan(EDITOR_DEMO_LOOP_MS - EDITOR_DEMO_RESET_MS);
        expect(state.name || state.desc).toMatch(/Renew a permit|check-up/);
        if ("picked" in state) expect(state.picked).toBe(true);
        else {
          expect(state.permitName).toBe("Permits");
          // A vertical reorder must leave Contact at the same depth and path.
          const rect = () => ({ x: 0, y: 0, width: 0, height: 0 });
          const before = findContact(
            scene.props.children({ ...state, moved: false }, rect, layout)
          );
          const after = findContact(scene.props.children({ ...state, moved: true }, rect, layout));
          expect(after).toBeDefined();
          expect(after?.level).toBe(1);
          expect(after?.path).toBe(before?.path);
        }
      }
    }
  );
});

type RowProps = { id?: string; level?: number; path?: string; children?: ReactNode };
function findContact(node: ReactNode): RowProps | undefined {
  let found: RowProps | undefined;
  Children.forEach(node, (child) => {
    if (!isValidElement<RowProps>(child) || found) return;
    found = child.props.id === "contact" ? child.props : findContact(child.props.children);
  });
  return found;
}
