import { Check, Plus, Search, Trash2 } from "lucide-react";
import { Collapse, Keyboard, Phone, Stage, Toggle, type Act } from "../../kit";
import { EDITOR_DEMO_LOOP_MS, EDITOR_DEMO_SPEED } from "../../editor-demo-timing";
import "./phone.css";

type S = {
  added: boolean;
  describing: boolean;
  desc: string;
  drawer: boolean;
  query: string;
  picked: boolean;
};

const TABS = ["General", "Tree", "Tasks", "Messages"];
const TASK_1 = "Where would you renew a permit?";
const TASK_2 = "Where would you book a check-up?";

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
  drawer: false,
  query: "",
  picked: false,
};
// The result: both tasks answered, each answer a chip
const poster: S = {
  ...initial,
  added: true,
  describing: false,
  desc: TASK_2,
  drawer: false,
  query: "heal",
  picked: true,
};

// The predictive bar follows the word being typed, as iOS's does
const COMPLETE: Record<string, [string, string]> = {
  W: ["Where", "What"],
  Wh: ["Where", "What"],
  Whe: ["Where", "When"],
  Wher: ["Where", "Whereas"],
  Where: ["Where’s", "Wherever"],
  w: ["would", "with"],
  wo: ["would", "work"],
  wou: ["would", "wouldn’t"],
  woul: ["would", "wouldn’t"],
  would: ["wouldn’t", "would’ve"],
  y: ["you", "your"],
  yo: ["you", "your"],
  you: ["your", "you’re"],
  b: ["book", "buy"],
  bo: ["book", "both"],
  boo: ["book", "booking"],
  book: ["booking", "books"],
  a: ["a", "an"],
  c: ["check-up", "can"],
  ch: ["check-up", "check"],
  che: ["check-up", "check"],
  chec: ["check-up", "check"],
  check: ["check-up", "checks"],
  "check-": ["check-up", "check-in"],
  "check-u": ["check-up", "check-ups"],
  "check-up": ["check-ups", "check-up?"],
  h: ["health", "home"],
  he: ["health", "help"],
  hea: ["health", "head"],
  heal: ["health", "healthy"],
};

function suggestions(typed: string): [string, string, string] {
  const word = typed.split(" ").pop() ?? "";
  if (!word) return typed ? ["a", "the", "and"] : ["The", "I", "A"];
  const [one, two] = COMPLETE[word.replace(/\?$/, "")] ?? [word, word];
  return [`“${word}”`, one, two];
}

async function press(a: Act<S>, at: string, x = 0.8) {
  await a.move({ at, x, y: 0.6 }, { duration: 110 });
  await a.click();
}

async function script(a: Act<S>) {
  a.mark("write");
  await press(a, "add-task");
  a.put({ added: true, describing: true });
  await a.wait(300);
  await a.type("desc", TASK_2, { interval: 18 });
  a.mark("open");
  await press(a, "add-answer-2");
  a.put({ describing: false, drawer: true });
  await a.wait(400);
  a.mark("search");
  await a.type("query", "heal", { interval: 35 });
  await press(a, "pick-health", 0.85);
  a.put({ picked: true });
  await a.wait(220);
  a.mark("done");
  await press(a, "done");
  a.put({ drawer: false });
  a.mark("result");
}

function Tabs() {
  return (
    <div className="utq-tabs">
      {TABS.map((label) => (
        <span key={label} className="utq-tab" data-active={label === "Tasks" || undefined}>
          {label}
        </span>
      ))}
    </div>
  );
}

function Chip({ name, trail }: { name: string; trail: string }) {
  return (
    <span className="utq-chip">
      <Check size={15} strokeWidth={2.5} aria-hidden />
      <span className="utq-chip__name">{name}</span>
      <span className="utq-chip__trail">{trail}</span>
    </span>
  );
}

function AddAnswer({ n }: { n: number }) {
  return (
    <span className="utq-add-answer" data-target={`add-answer-${n}`}>
      <Plus size={16} strokeWidth={2.25} aria-hidden />
      Add answer
    </span>
  );
}

/** Items that match, and the parents they sit under; the rest fade back */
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

export default function UsabilitreeTasksEditorPhone() {
  return (
    <Stage<S>
      width={420}
      height={620}
      compact={{ below: 420, width: 358, height: 540 }}
      initial={initial}
      poster={poster}
      script={script}
      play="once"
      loopMs={EDITOR_DEMO_LOOP_MS}
      speed={EDITOR_DEMO_SPEED}
      cursor={{ at: { wide: { x: 300, y: 560 }, compact: { x: 260, y: 500 } }, style: "touch" }}
      className="utq"
    >
      {(s, _rect, layout) => {
        const shown = shownIds(s.query);
        // The keyboard follows whichever field has the focus
        const typed = s.drawer ? s.query : s.desc;
        const keyboard = s.describing || s.drawer;
        return (
          <Phone width={layout === "compact" ? 326 : 360} className="utq-phone">
            <div className="utq-page">
              <Tabs />

              <div className="utq-swap">
                <div className="utq-new">
                  <div className="utq-head">
                    <span className="utq-label">Tasks</span>
                  </div>
                  <div className="utq-settings">
                    <span className="utq-setting">
                      <Toggle on={false} />
                      Randomize order
                    </span>
                    <span className="utq-setting">
                      <Toggle on={false} />
                      Parent answers
                    </span>
                  </div>

                  <div className="utq-task-list">
                    <div className="utq-task" data-target="task-1">
                      <span className="utq-task__n">1</span>
                      <span className="utq-task__q">{TASK_1}</span>
                      <Trash2 size={18} strokeWidth={2} className="utq-task__trash" aria-hidden />
                      <span className="utq-answers">
                        <Chip name="Business permits" trail="Home › Services" />
                      </span>
                    </div>

                    <Collapse open={s.added}>
                      <div className="utq-gap">
                        <div className="utq-task" data-target="task-2">
                          <span className="utq-task__n" data-target="task-number-2">
                            2
                          </span>
                          <span
                            className="utq-task__q utq-task__field"
                            data-focused={s.describing || undefined}
                          >
                            {s.desc}
                            {s.describing && <span className="utq-caret" key={s.desc} />}
                            <span
                              className="utq-placeholder"
                              data-show={(s.describing && !s.desc) || undefined}
                              aria-hidden
                            >
                              What should participants find?
                            </span>
                          </span>
                          <Trash2
                            size={18}
                            strokeWidth={2}
                            className="utq-task__trash"
                            aria-hidden
                          />
                          <span className="utq-answers">
                            {/* At phone width a chip and Add answer don't share a line: the chip opens above it */}
                            <Collapse open={s.picked}>
                              <div className="utq-chip-row">
                                <Chip name="Health services" trail="Home › Services" />
                              </div>
                            </Collapse>
                            <AddAnswer n={2} />
                          </span>
                        </div>
                      </div>
                    </Collapse>
                  </div>

                  <span className="utq-add-task" data-target="add-task">
                    <Plus size={18} strokeWidth={2} aria-hidden />
                    Add task
                  </span>
                </div>
              </div>
            </div>

            {/* The tree as a drawer from the bottom, over a dimmed page */}
            <div className="utq-scrim" data-show={s.drawer || undefined} aria-hidden />
            <div
              className="utq-drawer"
              data-open={s.drawer || undefined}
              aria-hidden={!s.drawer || undefined}
            >
              <span className="utq-drawer__handle" aria-hidden />
              <div className="utq-drawer__head">
                <span className="utq-drawer__title">Answer for task 2</span>
                <span className="utq-done" data-target="done">
                  Done
                </span>
              </div>
              <div className="utq-search" data-focused={(s.drawer && !s.picked) || undefined}>
                <Search size={18} strokeWidth={2.25} aria-hidden />
                <span className="utq-search__text">
                  {s.query}
                  {s.drawer && !s.picked && <span className="utq-caret" key={s.query} />}
                  <span
                    className="utq-placeholder utq-search__placeholder"
                    data-show={(s.drawer && !s.query) || undefined}
                    aria-hidden
                  >
                    Search the tree
                  </span>
                </span>
              </div>
              <div className="utq-options">
                {TREE.map((item) => (
                  <div
                    key={item.id}
                    className="utq-option"
                    data-parent={item.parent || undefined}
                    data-dim={!shown.has(item.id) || undefined}
                    data-picked={(item.id === "health" && s.picked) || undefined}
                    data-target={item.parent ? undefined : `pick-${item.id}`}
                    style={{ marginLeft: item.level * 16 }}
                  >
                    <span className="utq-option__name">
                      <Name name={item.name} query={s.query} />
                    </span>
                    {!item.parent && (
                      <Check
                        size={16}
                        strokeWidth={2.5}
                        className="utq-option__check"
                        aria-hidden
                      />
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="utq-dock" data-open={keyboard || undefined}>
              <Keyboard typed={typed} suggestions={suggestions(typed)} />
            </div>
          </Phone>
        );
      }}
    </Stage>
  );
}
