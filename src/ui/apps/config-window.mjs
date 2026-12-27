import { sectionId, keepTyped } from "./config-pages.mjs";

/**
 * Moving around the Configure window (docs/config-rework-plan.md): sections fold, and one way to jump to any of them —
 * from the list, the card, a "Players see" chip, a found setting or the problem in the footer.
 *
 * What the GM folded is kept per item, for as long as the world is open.
 */
const folds = new Map();
export const foldsOf = (key) => { if (!folds.has(key)) folds.set(key, new Map()); return folds.get(key); };

const FLASH_MS = 1400;

/**
 * o: { scope, open(): Map } → { go(section, { path, el }) }
 * go also takes the name of a page that joined another one ("access", "worn").
 */
export function wireConfigWindow(root, { scope, open }) {
  const reduced = () => root.ownerDocument.defaultView?.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches === true;

  function setFold(el, on) {
    if (!el) return;
    open().set(el.dataset.cfgFold, on);
    el.classList.toggle("is-open", on);
    el.querySelector("[data-cfg-toggle]")?.setAttribute("aria-expanded", String(on));
  }

  function go(tab, { path = "", el = null } = {}) {
    const sec = el?.closest("[data-cfg-sec]") ?? root.querySelector(`[data-cfg-sec="${sectionId(tab)}"]`);
    const page = sec?.closest(".bxf-config__panel")?.dataset.bxfTab;
    if (!page) return false;
    const nav = root.querySelector(`.bxf-config__nav [data-bxf-tab="${page}"]`);
    if (!nav?.classList.contains("is-active")) nav?.click();
    for (let f = (el ?? sec).closest("[data-cfg-fold]"); f; f = f.parentElement?.closest("[data-cfg-fold]")) setFold(f, true);
    setFold(sec, true);
    const target = el ?? (path ? controlAt(sec, path) : null);
    const show = target?.closest(".bxf-trow, .bxf-field, .bxf-brow, .bxf-thing, .bxf-formc__row, .bxf-sumrow, .bxf-switchrow, .bxf-see__row") ?? target ?? sec;
    show.scrollIntoView({ block: show === sec ? "start" : "center", behavior: reduced() ? "auto" : "smooth" });
    if (path && target?.matches?.("input, select, textarea, button")) target.focus({ preventScroll: true });
    if (show !== sec || el) flash(show);
    here();
    return true;
  }

  /** The control a problem is about: its own path, else the nearest part of it, else the first message in the section. */
  function controlAt(sec, path) {
    const all = [...sec.querySelectorAll("[data-path], [data-seg-path], [data-step-path]")];
    const at = (e) => e.dataset.path ?? e.dataset.segPath ?? e.dataset.stepPath;
    for (let p = path.replace(/\[(\d+)\]/g, ".$1"); p.includes("."); p = p.slice(0, p.lastIndexOf("."))) {
      const hit = all.find((e) => at(e) === p) ?? all.find((e) => at(e).startsWith(`${p}.`));
      if (hit) return hit;
    }
    return all.find((e) => at(e) === path) ?? sec.querySelector(".is-invalid, .is-bad, .is-empty, .bxf-field-error");
  }

  function flash(el) {
    el.classList.add("bxf-cfgfind__flash");
    scope.timeout(() => el.classList.remove("bxf-cfgfind__flash"), FLASH_MS);
  }

  /** The list marks the section being read. */
  function here() {
    const panel = root.querySelector(".bxf-config__panel.is-active");
    if (!panel) return;
    const top = panel.getBoundingClientRect().top + 60;
    const secs = [...panel.querySelectorAll("[data-cfg-sec]")];
    const atEnd = panel.scrollTop > 0 && panel.scrollTop + panel.clientHeight >= panel.scrollHeight - 2;
    const now = atEnd ? secs.at(-1) : secs.filter((s) => s.getBoundingClientRect().top <= top).at(-1) ?? secs[0];
    for (const b of root.querySelectorAll(".bxf-config__sub")) b.classList.toggle("is-here", b.dataset.cfgGo === now?.dataset.cfgSec);
  }

  scope.listen(root, "click", (e) => {
    const t = e.target.closest?.("[data-cfg-toggle], [data-cfg-go], [data-cfg-problem]");
    if (!t || !root.contains(t)) return;
    if (t.dataset.cfgGo) { go(t.dataset.cfgGo); return; }
    if (t.dataset.cfgProblem !== undefined) { go(t.dataset.tab, { path: t.dataset.cfgProblem }); return; }
    const f = t.closest("[data-cfg-fold]");
    setFold(f, !f.classList.contains("is-open"));
    here();
  });
  // Before the window reads the field: over 100 % becomes 100 %.
  scope.listen(root, "input", (e) => {
    const el = e.target;
    if (!el.matches?.('input[inputmode][data-path], input[type="number"][data-path]')) return;
    const kept = keepTyped(el.dataset.path, el.value, el.dataset.max || NaN);
    if (kept !== el.value) el.value = kept;
  }, { capture: true });
  scope.listen(root, "scroll", (e) => { if (e.target.classList?.contains("bxf-config__panel")) here(); }, { capture: true, passive: true });
  scope.listen(root, "click", (e) => { if (e.target.closest?.(".bxf-config__nav [data-bxf-tab]")) here(); });

  return { go, here };
}
