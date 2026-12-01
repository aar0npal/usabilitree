import { describe, it, expect } from "vitest";
import { installTranslateDomGuard, type NodeMethods } from "../translate-dom-guard";

// Minimal stand-in for DOM nodes: the real methods throw when the node is not a child.
class FakeNode {
  parentNode: FakeNode | null = null;
  childNodes: FakeNode[] = [];

  removeChild(child: FakeNode) {
    const index = this.childNodes.indexOf(child);
    if (index === -1) throw new Error("NotFoundError");
    this.childNodes.splice(index, 1);
    child.parentNode = null;
    return child;
  }

  insertBefore(node: FakeNode, ref: FakeNode | null) {
    const index = ref === null ? this.childNodes.length : this.childNodes.indexOf(ref);
    if (index === -1) throw new Error("NotFoundError");
    this.childNodes.splice(index, 0, node);
    node.parentNode = this;
    return node;
  }

  append(...nodes: FakeNode[]) {
    for (const node of nodes) this.insertBefore(node, null);
  }
}

const proto = FakeNode.prototype as unknown as NodeMethods;
installTranslateDomGuard(proto);

// What a page translator does: take the text node out and put its own element in its place.
function translate(parent: FakeNode, text: FakeNode) {
  const font = new FakeNode();
  parent.childNodes[parent.childNodes.indexOf(text)] = font;
  font.parentNode = parent;
  text.parentNode = null;
  return font;
}

describe("installTranslateDomGuard", () => {
  it("still removes and inserts real children", () => {
    const parent = new FakeNode();
    const a = new FakeNode();
    const b = new FakeNode();
    parent.append(b);
    parent.insertBefore(a, b);
    expect(parent.childNodes).toEqual([a, b]);
    parent.removeChild(a);
    expect(parent.childNodes).toEqual([b]);
  });

  it("skips removing a node a translator already replaced", () => {
    const button = new FakeNode();
    const label = new FakeNode();
    button.append(label);
    const font = translate(button, label);

    expect(button.removeChild(label)).toBe(label);
    expect(button.childNodes).toEqual([font]);
  });

  it("appends when the reference node was replaced", () => {
    const button = new FakeNode();
    const label = new FakeNode();
    button.append(label);
    const font = translate(button, label);
    const icon = new FakeNode();

    button.insertBefore(icon, label);
    expect(button.childNodes).toEqual([font, icon]);
  });

  it("wraps the methods only once", () => {
    const { removeChild, insertBefore } = FakeNode.prototype;
    installTranslateDomGuard(proto);
    expect(FakeNode.prototype.removeChild).toBe(removeChild);
    expect(FakeNode.prototype.insertBefore).toBe(insertBefore);
  });
});
