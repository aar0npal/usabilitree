import { Fragment, type CSSProperties } from "react";
import {
  ChevronDown,
  ChevronsDownUp,
  ChevronsUpDown,
  Eye,
  GripVertical,
  Keyboard as KeyboardIcon,
  FileText,
  IndentDecrease,
  IndentIncrease,
  ListChecks,
  MessageSquareCode,
  Plus,
  Settings,
  Trash2,
  Upload,
} from "lucide-react";
import { Collapse, Roll, Stage, Toggle, Window, type Act, type Point } from "../../kit";
import { EDITOR_DEMO_LOOP_MS, EDITOR_DEMO_SPEED } from "../../editor-demo-timing";
import "./tree.css";

type RowId = "permits" | "new" | "health";
type S = {
  editing: RowId | null;
  added: boolean;
  level: number;
  name: string;
  permitName: string;
  moving: boolean;
  scrolled: boolean;
  grip: boolean;
  lifted: boolean;
  drag: Point;
  slot: boolean;
  /** Top of the drop line, measured from the row Contact lands above. */
  lineTop: number;
  moved: boolean;
};

const TREE = [
  { id: "home", name: "Home", level: 0, parent: true },
  { id: "services", name: "Services", level: 1, parent: true },
  { id: "permits", name: "Business permits", level: 2, parent: false },
  { id: "health", name: "Health services", level: 2, parent: false },
  { id: "about", name: "About us", level: 1, parent: false },
  { id: "contact", name: "Contact", level: 1, parent: false },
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

const TABS = [
  { label: "General", icon: Settings },
  { label: "Tree", icon: FileText },
  { label: "Tasks", icon: ListChecks },
  { label: "Messages", icon: MessageSquareCode },
];

const OFFSTAGE = { wide: { x: 772, y: 300 }, compact: { x: 404, y: 230 } };

const initial: S = {
  editing: null,
  added: false,
  level: 2,
  name: "",
  permitName: "Business permits",
  moving: false,
  scrolled: false,
  grip: false,
  lifted: false,
  drag: { x: 0, y: 0 },
  slot: false,
  lineTop: 0,
  moved: false,
};
// The poster keeps the completed inline edit visible.
const poster: S = {
  ...initial,
  editing: "new",
  added: true,
  level: 3,
  name: "Renew a permit",
  permitName: "Permits",
};

async function press(a: Act<S>, at: string, x = 0.8) {
  await a.move({ at, x, y: 0.6 }, { duration: 110 });
  await a.click();
}

async function script(a: Act<S>) {
  a.mark("build");
  await press(a, "row-permits", 0.45);
  a.put({ editing: "permits" });
  await a.type("permitName", "Permits", { interval: 12 });
  await press(a, "tool-add-permits");
  a.put({ added: true, editing: "new" });
  await a.wait(250);
  a.mark("edit");
  await a.type("name", "Renew a permit", { interval: 22 });
  await press(a, "tool-indent-new");
  a.put({ level: 3 });
  await a.wait(180);
  a.mark("move");
  a.put({ moving: true, scrolled: true, editing: null });
  await a.wait(400);
  // Mark the gap above About us, where Contact lands (layout box: ignores the scroll transform)
  const rows = a.rect("rows", { layout: true });
  const about = a.rect("row-about", { layout: true });
  a.put({ lineTop: about.y - rows.y - 5 });
  const from = a.center("grip-contact");
  await a.move(from, { duration: 110 });
  a.put({ grip: true });
  await a.drag(
    { x: from.x, y: from.y - 44 },
    (at) => {
      a.put({
        lifted: true,
        drag: { x: at.x - from.x, y: at.y - from.y },
        slot: at.y < from.y - 20,
      });
    },
    { duration: 480, path: (t, start, end) => ({ x: start.x, y: start.y + (end.y - start.y) * t }) }
  );
  a.put({ lifted: false, moved: true, slot: false, grip: false });
  a.mark("result");
  await a.move({ x: from.x + 220, y: from.y + 12 }, { duration: 120 });
}

function Tools({ id, show, canIndent }: { id: RowId; show: boolean; canIndent: boolean }) {
  return (
    <span className="ute-tools" data-show={show || undefined}>
      <span className="ute-tool" data-target={`tool-outdent-${id}`} data-cursor="pointer">
        <IndentDecrease size={16} strokeWidth={2} aria-hidden />
      </span>
      <span
        className="ute-tool"
        data-target={`tool-indent-${id}`}
        data-cursor="pointer"
        data-disabled={!canIndent || undefined}
      >
        <IndentIncrease size={16} strokeWidth={2} aria-hidden />
      </span>
      <span className="ute-tool" data-target={`tool-add-${id}`} data-cursor="pointer">
        <Plus size={16} strokeWidth={2} aria-hidden />
      </span>
      <span
        className="ute-tool ute-tool--delete"
        data-target={`tool-delete-${id}`}
        data-cursor="pointer"
      >
        <Trash2 size={16} strokeWidth={2} aria-hidden />
      </span>
    </span>
  );
}

function Row({
  id,
  name,
  level,
  parent,
  editing,
  placeholder,
  tools,
  path,
  order,
  motion,
  moving,
  lifted,
  grip,
}: {
  id: string;
  name: string;
  level: number;
  parent: boolean;
  editing: boolean;
  placeholder?: string;
  tools?: React.ReactNode;
  path?: string;
  order?: number;
  motion?: CSSProperties;
  moving?: boolean;
  lifted?: boolean;
  grip?: boolean;
}) {
  return (
    <div
      className="ute-row"
      data-target={`row-${id}`}
      data-cursor={moving ? "open" : "ibeam"}
      data-moving={moving || undefined}
      data-lifted={lifted || undefined}
      data-parent={parent || undefined}
      data-editing={editing || undefined}
      style={{ marginLeft: level * 16, ["--i" as string]: order, ...motion }}
    >
      {id === "contact" && (
        <span
          className="ute-grip"
          data-target="grip-contact"
          data-cursor="open"
          data-show={grip || lifted || undefined}
        >
          <GripVertical size={14} strokeWidth={2} aria-hidden />
        </span>
      )}
      <span className="ute-name">
        {name}
        {editing && <span className="ute-caret" key={name} />}
        {placeholder && (
          <span className="ute-placeholder" data-show={(editing && !name) || undefined} aria-hidden>
            {placeholder}
          </span>
        )}
      </span>
      <span className="ute-end">
        {/* A leaf's path is its answer in the Tasks tab; a parent has none, and a nameless row has none yet */}
        {path !== undefined && (
          <span className="ute-path" data-show={(!parent && name.trim() !== "") || undefined}>
            {/* Mount after compact mode reveals the badge so Roll can measure its text. */}
            {id === "contact" && moving ? (
              <Roll variant="fade" align="end">
                {path}
              </Roll>
            ) : (
              path
            )}
          </span>
        )}
        {tools}
        <ChevronDown className="ute-chevron" size={16} strokeWidth={2} aria-hidden />
      </span>
    </div>
  );
}

export default function UsabilitreeTreeEditor() {
  return (
    <Stage<S>
      width={720}
      height={480}
      compact={{ below: 720, width: 358, height: 340 }}
      initial={initial}
      poster={poster}
      script={script}
      play="once"
      loopMs={EDITOR_DEMO_LOOP_MS}
      speed={EDITOR_DEMO_SPEED}
      cursor={{ at: OFFSTAGE }}
      className="ute"
    >
      {(s, rect, layout) => {
        const nested = s.added && s.level === 3;
        const permitPath = `${PATH.services}/${slug(s.permitName)}`;
        // Indent needs a row above at the same level to nest under
        const canIndent: Record<RowId, boolean> = {
          permits: false,
          new: s.level === 2,
          health: true,
        };
        const tools = (id: RowId) => (
          <Tools id={id} show={s.editing === id} canIndent={canIndent[id]} />
        );
        const motion = (id: string): CSSProperties | undefined => {
          if (!s.moving) return undefined;
          if (id === "contact")
            return {
              transform: `translate(${s.lifted ? s.drag.x : 0}px, ${s.lifted ? s.drag.y : s.moved ? -44 : 0}px)`,
              marginRight: s.lifted ? 40 : 0,
              transformOrigin: "-9px 50%",
            };
          if (id === "about" && (s.slot || s.moved)) return { transform: `translateY(${44}px)` };
          return undefined;
        };
        return (
          <>
            <div className="ute-mask" data-moving={s.moving || undefined}>
              <Window url="usabilitree.com/treetest/setup" urlShape="pill" className="ute-win">
                <div className="ute-body">
                  {layout === "wide" && (
                    <div className="ute-tabs">
                      {TABS.map(({ label, icon: TabIcon }) => (
                        <span
                          key={label}
                          className="ute-tab"
                          data-active={label === "Tree" || undefined}
                        >
                          <TabIcon size={16} strokeWidth={2} aria-hidden />
                          {label}
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="ute-swap">
                    <div className="ute-new">
                      <div className="ute-head ute-head--new" data-target="head">
                        <span className="ute-heading">
                          <span className="ute-label">Tree Structure</span>
                          <span className="ute-badge">New</span>
                        </span>
                        <span className="ute-head-actions">
                          <span className="ute-paths-control">
                            <span className="ute-paths-label">Paths</span>
                            <Toggle on aria-label="Paths" />
                          </span>
                          <span className="ute-head-divider" aria-hidden />
                          <span className="ute-head-icons">
                            <span
                              className="ute-head-button"
                              role="button"
                              aria-label="Expand all"
                              data-target="header-chevronsupdown"
                              data-cursor="pointer"
                            >
                              <ChevronsUpDown size={16} strokeWidth={2} aria-hidden />
                            </span>
                            <span
                              className="ute-head-button"
                              role="button"
                              aria-label="Collapse all"
                              data-target="header-chevronsdownup"
                              data-cursor="pointer"
                            >
                              <ChevronsDownUp size={16} strokeWidth={2} aria-hidden />
                            </span>
                            <span
                              className="ute-head-button"
                              role="button"
                              aria-label="What participants will see"
                              data-target="header-eye"
                              data-cursor="pointer"
                            >
                              <Eye size={16} strokeWidth={2} aria-hidden />
                            </span>
                            <span
                              className="ute-head-button"
                              role="button"
                              aria-label="Import"
                              data-target="header-upload"
                              data-cursor="pointer"
                            >
                              <Upload size={16} strokeWidth={2} aria-hidden />
                            </span>
                            <span
                              className="ute-head-button ute-head-keyboard"
                              role="button"
                              aria-label="Keyboard shortcuts"
                              data-target="header-keyboard"
                              data-cursor="pointer"
                            >
                              <KeyboardIcon size={16} strokeWidth={2} aria-hidden />
                            </span>
                          </span>
                        </span>
                      </div>
                      <div className="ute-editor" data-moving={s.moving || undefined}>
                        <div
                          className="ute-rows"
                          data-target="rows"
                          data-in
                          data-moving={s.moving || undefined}
                          data-scrolled={s.scrolled || undefined}
                        >
                          {TREE.map((item, i) => (
                            <Fragment key={item.id}>
                              {item.id === "health" ? (
                                // Deletable: its Collapse carries the gap above it, so the rows below close up whole
                                <Collapse open={false}>
                                  <div className="ute-gap">
                                    <Row
                                      id="health"
                                      name={item.name}
                                      level={item.level}
                                      parent={false}
                                      editing={s.editing === "health"}
                                      tools={tools("health")}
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
                                  moving={item.id === "contact" && s.moving}
                                  lifted={item.id === "contact" && s.lifted}
                                  grip={s.grip}
                                  parent={item.parent || (item.id === "permits" && nested)}
                                  editing={s.editing === item.id}
                                  tools={item.id === "permits" ? tools("permits") : undefined}
                                  path={item.id === "permits" ? permitPath : PATH[item.id]}
                                  order={i}
                                />
                              )}
                              {/* The new item is a sibling in the list; its Collapse carries the gap above it */}
                              {item.id === "permits" && (
                                <Collapse open={s.added}>
                                  <div className="ute-gap">
                                    <Row
                                      motion={motion("new")}
                                      id="new"
                                      name={s.name}
                                      level={s.level}
                                      parent={false}
                                      editing={s.editing === "new"}
                                      placeholder="Item name"
                                      tools={tools("new")}
                                      path={`${s.level === 3 ? permitPath : PATH.services}/${slug(s.name)}`}
                                    />
                                  </div>
                                </Collapse>
                              )}
                            </Fragment>
                          ))}

                          <span
                            className="ute-insertion"
                            data-show={s.slot || undefined}
                            style={{ left: 16, top: s.lineTop }}
                            aria-hidden
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </Window>
            </div>
          </>
        );
      }}
    </Stage>
  );
}
