import { Fragment, type CSSProperties } from "react";
import {
  ChevronDown,
  ChevronsDownUp,
  ChevronsUpDown,
  Eye,
  IndentDecrease,
  IndentIncrease,
  Plus,
  Trash2,
  Upload,
} from "lucide-react";
import { Collapse, Keyboard, Phone, Roll, Stage, Toggle, type Act } from "../../kit";
import { EDITOR_DEMO_LOOP_MS, EDITOR_DEMO_SPEED } from "../../editor-demo-timing";
import "./phone.css";

type RowId = "permits" | "new" | "health";

type S = {
  editing: RowId | null;
  added: boolean;
  level: number;
  name: string;
  permitName: string;
  moving: boolean;
  holding: boolean;
  lifted: boolean;
  dragY: number;
  slot: boolean;
  moved: boolean;
};

type Item = { id: string; name: string; level: number; parent: boolean; collapsed?: boolean };

const TREE: Item[] = [
  { id: "home", name: "Home", level: 0, parent: true },
  { id: "services", name: "Services", level: 1, parent: true },
  { id: "permits", name: "Business permits", level: 2, parent: false },
  { id: "health", name: "Health services", level: 2, parent: false },
  { id: "about", name: "About us", level: 1, parent: false },
  { id: "contact", name: "Contact", level: 1, parent: false },
  // Collapsed sections, so the list runs under the keyboard rather than stopping short
  { id: "news", name: "News", level: 1, parent: true, collapsed: true },
  { id: "events", name: "Events", level: 1, parent: true, collapsed: true },
  { id: "tourism", name: "Tourism", level: 1, parent: true, collapsed: true },
  { id: "careers", name: "Careers", level: 1, parent: false },
  { id: "faq", name: "FAQ", level: 1, parent: false },
];

// v1's sanitizeTreeTestLink, so every path is the one the Tasks tab takes as an answer
const slug = (name: string) =>
  name
    .trim()
    .toLowerCase()
    .replace(/ñ/g, "n")
    .replace(/[^\w\s-]/g, "")
    .replace(/\s+/g, "-");
// Each item's path is its ancestors' slugs and its own
const PATH: Record<string, string> = {};
{
  const trail: string[] = [];
  for (const item of TREE) {
    trail.length = item.level;
    trail.push(slug(item.name));
    PATH[item.id] = `/${trail.join("/")}`;
  }
}

// Too long for its row, a path drops whole segments from its start: the end tells two leaves apart, and a
// cut never lands mid-word. The budget is the row's text width at this level over a wide 13px character
const fit = (path: string, level: number) => {
  const max = Math.floor((304 - 16 * level) / 6.9);
  const parts = path.split("/").filter(Boolean);
  if (path.length <= max) return path;
  while (parts.length > 1 && `…/${parts.join("/")}`.length > max) parts.shift();
  return `…/${parts.join("/")}`;
};

const TABS = ["General", "Tree", "Tasks", "Messages"];

const initial: S = {
  editing: null,
  added: false,
  level: 2,
  name: "",
  permitName: "Business permits",
  moving: false,
  holding: false,
  lifted: false,
  dragY: 0,
  slot: false,
  moved: false,
};
const poster: S = {
  ...initial,
  editing: "new",
  added: true,
  level: 3,
  name: "Renew a permit",
  permitName: "Permits",
};

// The predictive bar follows the word being typed, as iOS's does
const COMPLETE: Record<string, [string, string]> = {
  R: ["Renew", "Request"],
  Re: ["Renew", "Request"],
  Ren: ["Renew", "Rent"],
  Rene: ["Renew", "Renewal"],
  Renew: ["Renewal", "Renewed"],
  a: ["a", "an"],
  p: ["permit", "pay"],
  pe: ["permit", "per"],
  per: ["permit", "permits"],
  perm: ["permit", "permits"],
  permi: ["permit", "permits"],
  permit: ["permits", "permit"],
  services: ["service", "Services"],
};

function suggestions(typed: string): [string, string, string] {
  const word = typed.split(" ").pop() ?? "";
  if (!word) return typed ? ["a", "the", "and"] : ["The", "I", "A"];
  const [one, two] = COMPLETE[word] ?? [word, word];
  return [`“${word}”`, one, two];
}

async function press(a: Act<S>, at: string, x = 0.8) {
  await a.move({ at, x, y: 0.6 }, { duration: 110 });
  await a.click();
}

async function script(a: Act<S>) {
  a.mark("build");
  await press(a, "row-permits");
  a.put({ editing: "permits" });
  await a.type("permitName", "Permits", { interval: 12 });
  await a.wait(300);
  await press(a, "tool-add", 0.5);
  a.put({ added: true, editing: "new" });
  await a.wait(180);
  a.mark("edit");
  await a.type("name", "Renew a permit", { interval: 20 });
  await press(a, "tool-indent", 0.5);
  a.put({ level: 3 });
  await press(a, "tool-done", 0.5);
  a.put({ editing: null, moving: true });
  await a.wait(300);
  a.mark("move");
  const source = a.rect("row-contact");
  const scale = source.height / 60;
  const from = { x: source.x + source.width - 40 * scale, y: source.y + 24 * scale };
  await a.move(from, { duration: 110 });
  a.put({ holding: true });
  await a.wait(140);
  await a.drag(
    { x: from.x, y: from.y - 68 * scale },
    (at) => {
      a.put({
        holding: false,
        lifted: true,
        dragY: (at.y - from.y) / scale,
        slot: at.y < from.y - 20 * scale,
      });
    },
    { duration: 400, path: (t, start, end) => ({ x: start.x, y: start.y + (end.y - start.y) * t }) }
  );
  a.put({ holding: false, lifted: false, moved: true, slot: false });
  a.mark("result");
}

function Row({
  id,
  name,
  level,
  parent,
  collapsed,
  editing,
  placeholder,
  path,
  order,
  motion,
  selected,
  holding,
  lifted,
}: {
  id: string;
  name: string;
  level: number;
  parent: boolean;
  collapsed?: boolean;
  editing: boolean;
  placeholder?: string;
  path?: string;
  order?: number;
  motion?: CSSProperties;
  selected?: boolean;
  holding?: boolean;
  lifted?: boolean;
}) {
  // A leaf keeps its path's line even before it has a name, so naming it never moves the row
  const leaf = path !== undefined && !parent;
  return (
    <div
      className="utp-row"
      data-target={`row-${id}`}
      data-parent={parent || undefined}
      data-leaf={leaf || undefined}
      data-collapsed={collapsed || undefined}
      data-editing={editing || undefined}
      data-selected={selected || undefined}
      data-holding={holding || undefined}
      data-lifted={lifted || undefined}
      style={{ marginLeft: level * 16, ["--i" as string]: order, ...motion }}
    >
      {id === "contact" && (
        <svg className="utp-hold-ring" width="32" height="32" viewBox="0 0 32 32" aria-hidden>
          <circle className="utp-hold-track" cx="16" cy="16" r="14" />
          <circle className="utp-hold-progress" cx="16" cy="16" r="14" pathLength="100" />
        </svg>
      )}
      <span className="utp-text">
        <span className="utp-name">
          {name}
          {editing && <span className="utp-caret" key={name} />}
          {placeholder && (
            <span
              className="utp-placeholder"
              data-show={(editing && !name) || undefined}
              aria-hidden
            >
              {placeholder}
            </span>
          )}
        </span>
        {path !== undefined && (
          <span className="utp-path" data-show={(leaf && name.trim() !== "") || undefined}>
            {id === "contact" ? <Roll variant="fade">{fit(path, level)}</Roll> : fit(path, level)}
          </span>
        )}
      </span>
      <ChevronDown className="utp-chevron" size={18} strokeWidth={2} aria-hidden />
    </div>
  );
}

export default function UsabilitreeTreeEditorPhone() {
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
      className="utp"
    >
      {(s, _rect, layout) => {
        const nested = s.added && s.level === 3;
        const permitPath = `${PATH.services}/${slug(s.permitName)}`;
        // Indent needs a row above at the same level to nest under
        // Health services has Business permits above it at the same level; the new row only before it's nested
        const canIndent = s.editing === "health" || (s.editing === "new" && s.level === 2);
        // The keyboard follows the focused field's text
        const focused =
          s.editing === "permits"
            ? s.permitName
            : s.editing === "health"
              ? "Health services"
              : s.name;
        const motion = (id: string): CSSProperties | undefined => {
          if (!s.moving) return undefined;
          if (id === "contact")
            return {
              transform: `translateY(${s.lifted ? s.dragY : s.moved ? -68 : 0}px)`,
              transformOrigin: "calc(100% - 40px) 24px",
              marginRight: s.lifted ? 8 : 0,
            };
          if (id === "about" && (s.slot || s.moved)) return { transform: "translateY(68px)" };
          return undefined;
        };
        return (
          <Phone width={layout === "compact" ? 326 : 360} className="utp-phone">
            <div className="utp-page">
              <div className="utp-tabs">
                {TABS.map((label) => (
                  <span key={label} className="utp-tab" data-active={label === "Tree" || undefined}>
                    {label}
                  </span>
                ))}
              </div>

              <div className="utp-swap">
                <div className="utp-new">
                  <div className="utp-head utp-head--new" data-target="head">
                    <span className="utp-heading">
                      <span className="utp-label">Tree Structure</span>
                      <span className="utp-badge">New</span>
                    </span>
                    <span className="utp-head-actions">
                      <span className="utp-paths-control">
                        <span className="utp-paths-label">Paths</span>
                        <Toggle on aria-label="Paths" />
                      </span>
                      <span className="utp-head-divider" aria-hidden />
                      <span className="utp-head-icons">
                        <span
                          className="utp-head-button"
                          role="button"
                          aria-label="Expand all"
                          data-target="header-chevronsupdown"
                          data-cursor="pointer"
                        >
                          <ChevronsUpDown size={16} strokeWidth={2} aria-hidden />
                        </span>
                        <span
                          className="utp-head-button"
                          role="button"
                          aria-label="Collapse all"
                          data-target="header-chevronsdownup"
                          data-cursor="pointer"
                        >
                          <ChevronsDownUp size={16} strokeWidth={2} aria-hidden />
                        </span>
                        <span
                          className="utp-head-button"
                          role="button"
                          aria-label="What participants will see"
                          data-target="header-eye"
                          data-cursor="pointer"
                        >
                          <Eye size={16} strokeWidth={2} aria-hidden />
                        </span>
                        <span
                          className="utp-head-button"
                          role="button"
                          aria-label="Import"
                          data-target="header-upload"
                          data-cursor="pointer"
                        >
                          <Upload size={16} strokeWidth={2} aria-hidden />
                        </span>
                      </span>
                    </span>
                  </div>
                  <div className="utp-editor">
                    <div
                      className="utp-rows"
                      data-target="rows"
                      data-moving={s.moving || undefined}
                      data-in
                    >
                      {TREE.map((item, i) => (
                        <Fragment key={item.id}>
                          {item.id === "health" ? (
                            // Deletable: its Collapse carries the gap above it, so the rows below close up whole
                            <Collapse open={false}>
                              <div className="utp-gap">
                                <Row
                                  id="health"
                                  name={item.name}
                                  level={item.level}
                                  parent={false}
                                  editing={s.editing === "health"}
                                  path={PATH.health}
                                  order={i}
                                />
                              </div>
                            </Collapse>
                          ) : (
                            <Row
                              id={item.id}
                              name={item.id === "permits" ? s.permitName : item.name}
                              level={item.level}
                              motion={motion(item.id)}
                              holding={item.id === "contact" && s.holding}
                              lifted={item.id === "contact" && s.lifted}
                              parent={item.parent || (item.id === "permits" && nested)}
                              collapsed={item.collapsed}
                              editing={s.editing === item.id}
                              path={item.id === "permits" ? permitPath : PATH[item.id]}
                              order={i}
                            />
                          )}
                          {item.id === "permits" && (
                            <Collapse open={s.added}>
                              <div className="utp-gap">
                                <Row
                                  id="new"
                                  name={s.name}
                                  level={s.level}
                                  parent={false}
                                  editing={s.editing === "new"}
                                  placeholder="Item name"
                                  path={`${s.level === 3 ? permitPath : PATH.services}/${slug(s.name)}`}
                                />
                              </div>
                            </Collapse>
                          )}
                        </Fragment>
                      ))}

                      <span className="utp-insertion" data-show={s.slot || undefined} aria-hidden />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="utp-dock" data-open={s.editing !== null || undefined}>
              <div className="utp-bar">
                <span className="utp-tool" data-target="tool-outdent">
                  <IndentDecrease size={18} strokeWidth={2} aria-hidden />
                  Outdent
                </span>
                <span
                  className="utp-tool"
                  data-target="tool-indent"
                  data-disabled={!canIndent || undefined}
                >
                  <IndentIncrease size={18} strokeWidth={2} aria-hidden />
                  Indent
                </span>
                {/* Add and Delete are icon-only: + and a bin read on their own; the indent glyphs don't */}
                <span
                  className="utp-tool utp-tool--icon"
                  data-target="tool-add"
                  aria-label="Add item"
                >
                  <Plus size={18} strokeWidth={2} aria-hidden />
                </span>
                <span
                  className="utp-tool utp-tool--icon utp-tool--delete"
                  data-target="tool-delete"
                  aria-label="Delete item"
                >
                  <Trash2 size={18} strokeWidth={2} aria-hidden />
                </span>
                <span className="utp-done" data-target="tool-done">
                  Done
                </span>
              </div>
              <Keyboard typed={focused} suggestions={suggestions(focused)} />
            </div>
          </Phone>
        );
      }}
    </Stage>
  );
}
