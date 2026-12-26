/**
 * Typing survives a redraw (bug hunt 2026-12-24). Chrome fires `change` on a box that a redraw takes away while
 * someone types in it, so a hit on the creature saved a half-typed "4" of "45" as its maximum Health. A Buxa window
 * now holds such events back, and puts the box, its text and the cursor back after the redraw. Text put back by
 * script fires no `change` of its own when the box is left, so that one is sent from here.
 */
const PLAIN = new Set(["button", "submit", "reset", "checkbox", "radio", "range", "color", "file", "image", "hidden"]);
const isBox = (el) => el?.tagName === "TEXTAREA" || el?.tagName === "SELECT" || (el?.tagName === "INPUT" && !PLAIN.has(el.type));
/** A button reached with the Tab key keeps its place too, or the next Tab starts over at the top of the page. */
const isTabbed = (el) => !isBox(el) && (el?.tagName === "BUTTON" || el?.tagName === "A" || el?.tagName === "INPUT") && el.matches(":focus-visible");
const isText = (el) => isBox(el) && el.tagName !== "SELECT";

/** What makes a box the same box after a redraw: its tag, name and data marks. */
function markOf(el) {
  const data = [...el.attributes].filter((a) => a.name === "name" || a.name === "id" || a.name.startsWith("data-")).map((a) => `${a.name}=${a.value}`);
  return [el.tagName, ...(data.length ? data.sort() : [el.className])].join("|");
}
const twins = (root, mark) => [...root.querySelectorAll("input, textarea, select, button, a")].filter((el) => markOf(el) === mark);

/** True while a box gets its focus back: nothing should open or select because of it. */
let restoring = false;
export const isRestoringTyping = () => restoring;

export function createTypingKeeper() {
  const edited = new WeakSet(); // typed in, not saved yet
  const owed = new WeakSet(); // its text was put back by script: `change` has to be sent by hand
  let swapping = false;
  let kept = null;
  const settle = (el) => { edited.delete(el); return owed.delete(el); };
  const send = (el) => el.dispatchEvent(new el.ownerDocument.defaultView.Event("change", { bubbles: true }));

  return {
    wire(root, scope) {
      scope.listen(root, "input", (e) => { if (isText(e.target)) edited.add(e.target); }, { capture: true });
      scope.listen(root, "change", (e) => {
        if (swapping) return e.stopImmediatePropagation();
        settle(e.target);
      }, { capture: true });
      scope.listen(root, "focusout", (e) => { if (!swapping && settle(e.target)) send(e.target); }, { capture: true });
      // Enter hands the text over (an "add" box empties itself then): it is not put back.
      scope.listen(root, "keydown", (e) => {
        const el = e.target;
        if (e.key !== "Enter" || el.tagName !== "INPUT") return;
        edited.delete(el);
        if (!owed.has(el)) return;
        // The browser sends its own `change` right after this key when it can: only a missing one is sent.
        setTimeout(() => { if (owed.delete(el) && el.isConnected && !e.defaultPrevented) send(el); }, 0);
      }, { capture: true });
    },

    /** Runs the redraw `swap` with the box in use remembered and its events held back. */
    around(root, swap) {
      const el = root?.ownerDocument?.activeElement;
      if (el && root.contains(el) && (isBox(el) || isTabbed(el))) {
        const mark = markOf(el);
        let from = null;
        let to = null;
        try { from = el.selectionStart; to = el.selectionEnd; } catch { /* a number box has no cursor to read */ }
        kept = { el, mark, at: twins(root, mark).indexOf(el), edited: edited.has(el), value: el.value, from, to };
      }
      swapping = true;
      try { return swap(); } finally { swapping = false; }
    },

    /**
     * After the redraw: puts the box back and returns what it remembered. Called again with that (`again`) once the
     * window has added its own parts; a newer redraw in between has its own memory, and the old one does nothing.
     */
    restore(root, again = null) {
      const k = kept;
      if (!k || !root || (again && again !== k)) return k;
      if (again) kept = null;
      const doc = root.ownerDocument;
      const now = doc.activeElement;
      if (now === k.el || (again && now === k.back)) return k;
      const el = twins(root, k.mark)[k.at];
      // Someone is already elsewhere (a dialog, another box): leave them there.
      if (!el || el.disabled || (now && now !== doc.body && now !== el)) return k;
      restoring = true;
      try {
        if (now !== el) el.focus({ preventScroll: true });
        if (doc.activeElement !== el) return k; // its tab is not shown
        k.back = el;
        if (!isText(el)) return k;
        if (k.edited) {
          el.value = "";
          el.value = k.value;
          edited.add(el);
          owed.add(el);
        }
        if (k.from !== null) el.setSelectionRange(Math.min(k.from, el.value.length), Math.min(k.to, el.value.length));
        else if (!k.edited) el.select();
        return k;
      } finally { restoring = false; }
    }
  };
}
