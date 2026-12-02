import { type CSSProperties } from "react";
import {
  Check,
  CheckCheck,
  FileText,
  ListChecks,
  MessageSquareCode,
  Plus,
  Search,
  Settings,
  Trash2,
} from "lucide-react";
import { Collapse, Field, Popover, Stage, Toggle, Window, type Act } from "../../kit";
import { EDITOR_DEMO_LOOP_MS, EDITOR_DEMO_SPEED } from "../../editor-demo-timing";
import "./tasks.css";

type S = {
  // Task 2 has been added; its question field has the focus
  added: boolean;
  describing: boolean;
  desc: string;
  picker: boolean;
  query: string;
  picked: boolean;
};

const TABS = [
  { label: "General", icon: Settings },
  { label: "Tree", icon: FileText },
  { label: "Tasks", icon: ListChecks },
  { label: "Messages", icon: MessageSquareCode },
];

const TASK_1 = "Where would you go to renew a business permit?";
const TASK_2 = "Where would you book a check-up?";

// The tree from the Tree tab demo
const TREE = [
  { id: "home", name: "Home", level: 0, parent: true },
  { id: "services", name: "Services", level: 1, parent: true },
  { id: "permits", name: "Business permits", level: 2, parent: false },
  { id: "health", name: "Health services", level: 2, parent: false },
  { id: "about", name: "About us", level: 1, parent: false },
  { id: "contact", name: "Contact", level: 1, parent: false },
];

const initial: S = {
  added: false,
  describing: false,
  desc: "",
  picker: false,
  query: "",
  picked: false,
};
// The result: every task answered, each answer a chip naming the item and where it sits. (With the
// picker open, it would cover the question it answers.)
const poster: S = {
  ...initial,
  added: true,
  describing: false,
  desc: TASK_2,
  picker: false,
  query: "heal",
  picked: true,
};

const STAGE = { wide: { width: 720, height: 500 }, compact: { width: 358, height: 340 } };

async function press(a: Act<S>, at: string, x = 0.8) {
  await a.move({ at, x, y: 0.6 }, { duration: 110 });
  await a.click();
}

async function script(a: Act<S>) {
  a.mark("write");
  if (a.layout === "wide") {
    await press(a, "add-task");
    a.put({ added: true, describing: true });
    await a.wait(250);
  } else a.put({ describing: true });
  await a.type("desc", TASK_2, { interval: 18 });
  a.mark("open");
  await press(a, a.layout === "wide" ? "add-answer-2" : "add-answer-1");
  a.put({ describing: false, picker: true });
  await a.wait(400);
  a.mark("search");
  await a.type("query", "heal", { interval: 35 });
  await press(a, "pick-health", 0.85);
  a.put({ picked: true });
  await a.wait(220);
  a.mark("done");
  await press(a, "done");
  a.put({ picker: false });
  a.mark("result");
}

function Tabs() {
  return (
    <div className="utk-tabs">
      {TABS.map(({ label, icon: TabIcon }) => (
        <span key={label} className="utk-tab" data-active={label === "Tasks" || undefined}>
          <TabIcon size={16} strokeWidth={2} aria-hidden />
          {label}
        </span>
      ))}
    </div>
  );
}

/** The picked answer: its width opens, so Add answer slides along instead of jumping */
function PickedChip({ open }: { open: boolean }) {
  return (
    <span className="utk-chip-slot" data-open={open || undefined}>
      <span className="utk-chip-slot__inner">
        <Chip name="Health services" trail="Home › Services" />
      </span>
    </span>
  );
}

function Chip({ name, trail }: { name: string; trail: string }) {
  return (
    <span className="utk-chip">
      <Check size={14} strokeWidth={2.5} aria-hidden />
      <span className="utk-chip__name">{name}</span>
      <span className="utk-chip__trail">{trail}</span>
    </span>
  );
}

/** At column width it reads "Answer", so a picked chip fits beside it on one line */
function AddAnswer({ n, short }: { n: number; short?: boolean }) {
  return (
    <span className="utk-add-answer" data-target={`add-answer-${n}`} data-cursor="pointer">
      <Plus size={14} strokeWidth={2.25} aria-hidden />
      {short ? "Answer" : "Add answer"}
    </span>
  );
}

/** A rows' name with the searched letters in bold */
function Name({ name, query }: { name: string; query: string }) {
  const at = query ? name.toLowerCase().indexOf(query.toLowerCase()) : -1;
  if (at === -1) return <>{name}</>;
  return (
    <>
      {name.slice(0, at)}
      <b>{name.slice(at, at + query.length)}</b>
      {name.slice(at + query.length)}
    </>
  );
}

/** Items that match, and the parents they sit under; the rest fade back, so the tree keeps its shape */
function shownIds(query: string) {
  if (!query) return new Set(TREE.map((item) => item.id));
  const shown = new Set<string>();
  TREE.forEach((item, index) => {
    if (!item.name.toLowerCase().includes(query.toLowerCase())) return;
    shown.add(item.id);
    let level = item.level;
    for (let i = index - 1; i >= 0 && level > 0; i -= 1) {
      if (TREE[i].level < level) {
        shown.add(TREE[i].id);
        level = TREE[i].level;
      }
    }
  });
  return shown;
}

export default function UsabilitreeTasksEditor() {
  return (
    <Stage<S>
      width={STAGE.wide.width}
      height={STAGE.wide.height}
      compact={{ below: 720, ...STAGE.compact }}
      initial={initial}
      poster={poster}
      script={script}
      play="once"
      loopMs={EDITOR_DEMO_LOOP_MS}
      speed={EDITOR_DEMO_SPEED}
      cursor={{ at: { wide: { x: 640, y: 460 }, compact: { x: 320, y: 390 } } }}
      className="utk"
    >
      {(s, rect, layout) => {
        const wide = layout === "wide";
        const shown = shownIds(s.query);
        // Wide, the picker opens upward from Task 2's answer row, its left edge on the row's.
        // At column width there's no room above or below, so it moves to stay in view, over the task, as a popover does
        const row = rect("answers-2");
        const task = rect("task-1");
        const pickerStyle: CSSProperties = wide
          ? { left: row.x - 8, bottom: STAGE.wide.height - row.y + 8, width: 300 }
          : { left: task.x, top: task.y - 6, width: task.width };
        return (
          <>
            <div className="utk-mask">
              <Window url="usabilitree.com/treetest/setup" urlShape="pill" className="utk-win">
                <div className="utk-body">
                  {wide && <Tabs />}

                  <div className="utk-swap">
                    <div className="utk-new">
                      <div className="utk-head">
                        <span className="utk-label">Tasks</span>
                        {wide && (
                          <span className="utk-settings">
                            <span className="utk-setting">
                              <Toggle on={false} />
                              Randomize order
                            </span>
                            <span className="utk-setting">
                              <Toggle on={false} />
                              Allow parent answers
                            </span>
                          </span>
                        )}
                      </div>

                      <div className="utk-task-list">
                        {wide ? (
                          <div className="utk-task" data-target="task-1">
                            <span className="utk-task__n">1</span>
                            <span className="utk-task__q">{TASK_1}</span>
                            <Trash2
                              size={16}
                              strokeWidth={2}
                              className="utk-task__trash"
                              aria-hidden
                            />
                            <span className="utk-answers">
                              <Chip name="Business permits" trail="Home › Services" />
                              <AddAnswer n={1} />
                            </span>
                          </div>
                        ) : (
                          <div className="utk-task" data-target="task-1">
                            <span className="utk-task__n">1</span>
                            <span
                              className="utk-task__q utk-task__field"
                              data-focused={s.describing || undefined}
                            >
                              {s.desc || "What should participants find?"}
                            </span>
                            <Trash2
                              size={16}
                              strokeWidth={2}
                              className="utk-task__trash"
                              aria-hidden
                            />
                            <span className="utk-answers">
                              <PickedChip open={s.picked} />
                              <AddAnswer n={1} short />
                            </span>
                          </div>
                        )}

                        {wide && (
                          <Collapse open={s.added}>
                            <div className="utk-gap">
                              <div className="utk-task" data-target="task-2">
                                <span
                                  className="utk-task__n utk-task__handle"
                                  data-target="task-grip"
                                  data-cursor="open"
                                >
                                  <span className="utk-task__digit">2</span>
                                </span>
                                <span
                                  className="utk-task__q utk-task__field"
                                  data-focused={s.describing || undefined}
                                >
                                  {s.desc}
                                  {s.describing && <span className="utk-caret" key={s.desc} />}
                                  <span
                                    className="utk-placeholder"
                                    data-show={(s.describing && !s.desc) || undefined}
                                    aria-hidden
                                  >
                                    What should participants find?
                                  </span>
                                </span>
                                <Trash2
                                  size={16}
                                  strokeWidth={2}
                                  className="utk-task__trash"
                                  aria-hidden
                                />
                                <span className="utk-answers" data-target="answers-2">
                                  <PickedChip open={s.picked} />
                                  <AddAnswer n={2} />
                                </span>
                              </div>
                            </div>
                          </Collapse>
                        )}
                      </div>

                      <span className="utk-add-task" data-target="add-task" data-cursor="pointer">
                        <Plus size={16} strokeWidth={2} aria-hidden />
                        Add task
                      </span>
                    </div>
                  </div>
                </div>
              </Window>
            </div>

            {/* Scaled from its top edge, which holds still as it opens and closes; the scale is a few percent, too small to read as a direction */}
            <Popover show={s.picker} origin="top left" className="utk-picker" style={pickerStyle}>
              <div className="utk-picker__head">
                <Field
                  className="utk-search"
                  value={s.query}
                  focused={s.picker && !s.picked}
                  placeholder="Search the tree"
                  leading={<Search size={14} strokeWidth={2.25} aria-hidden />}
                />
                <span className="utk-done" data-target="done" data-cursor="pointer">
                  <CheckCheck size={14} strokeWidth={2.25} aria-hidden />
                  Done
                </span>
              </div>
              <div className="utk-options">
                {TREE.map((item) => (
                  <div
                    key={item.id}
                    className="utk-option"
                    data-parent={item.parent || undefined}
                    data-dim={!shown.has(item.id) || undefined}
                    data-picked={(item.id === "health" && s.picked) || undefined}
                    data-target={item.parent ? undefined : `pick-${item.id}`}
                    data-cursor={item.parent ? undefined : "pointer"}
                    style={{ marginLeft: item.level * 14 }}
                  >
                    <span className="utk-option__name">
                      <Name name={item.name} query={s.query} />
                    </span>
                    {!item.parent && (
                      <Check
                        size={14}
                        strokeWidth={2.5}
                        className="utk-option__check"
                        aria-hidden
                      />
                    )}
                  </div>
                ))}
              </div>
            </Popover>
          </>
        );
      }}
    </Stage>
  );
}
