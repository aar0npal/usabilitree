/**
 * Browser page translators (Google Translate, Edge) swap React's text nodes for
 * their own `<font>` elements. React still holds the original nodes, so a later
 * `removeChild` or `insertBefore` names a node that is no longer in the parent.
 * The browser then throws `NotFoundError` and the error boundary replaces the page.
 *
 * These guards skip a removal whose node has already left the parent, and append
 * an insertion whose reference node has left. See
 * https://github.com/facebook/react/issues/11538
 */
export type NodeMethods = Pick<Node, "removeChild" | "insertBefore">;

const GUARDED = Symbol.for("usabilitree.translateDomGuard");

export function installTranslateDomGuard(proto: NodeMethods = Node.prototype) {
  const target = proto as NodeMethods & { [GUARDED]?: true };
  if (target[GUARDED]) return;
  target[GUARDED] = true;

  const removeChild = proto.removeChild;
  proto.removeChild = function <T extends Node>(this: Node, child: T): T {
    if (child.parentNode !== this) return child;
    return removeChild.call(this, child) as T;
  };

  const insertBefore = proto.insertBefore;
  proto.insertBefore = function <T extends Node>(this: Node, node: T, ref: Node | null): T {
    return insertBefore.call(this, node, ref && ref.parentNode !== this ? null : ref) as T;
  };
}
