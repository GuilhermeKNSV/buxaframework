import { startsOpen } from "./settings-pages.mjs";

/**
 * Moving around the Buxa settings window (docs/settings-rework-plan.md): sections fold, the list marks the one being
 * read, and one way to jump to a section, a setting, an editor's field or a problem. What was folded is kept while
 * the world is open.
 */
export const folds = new Map();
const FLASH_MS = 1400;
const isOpen = (id) => folds.get(id) ?? startsOpen(id);

/** An editor drew itself again: show the sections this page has, folded or open as they were. */
export function paintSections(root, ids) {
  for (const el of root.querySelectorAll("[data-set-sec]")) {
    el.classList.toggle("is-shown", ids.includes(el.dataset.setSec));
    fold(el, isOpen(el.dataset.setSec), false);
  }
}

function fold(el, on, keep = true) {
  if (keep) folds.set(el.dataset.setSec, on);
  el.classList.toggle("is-open", on);
  el.querySelector("[data-set-toggle]")?.setAttribute("aria-expanded", String(on));
}

/** o: { scope } → { go({ sec, key, text, path }), here() } */
export function wireSettingsNav(root, { scope }) {
  const main = () => root.querySelector("[data-set-main]");
  const calm = () => root.ownerDocument.defaultView?.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches === true;

  function field(sec, { key, text, path }) {
    if (key) return sec.querySelector(`[data-set-row="${key}"]`);
    if (path) return [...sec.querySelectorAll("[data-path], [data-fpath], [data-seg-path]")].find((e) => (e.dataset.path ?? e.dataset.fpath ?? e.dataset.segPath) === path)?.closest(".bxf-srow, .bxf-slist__row, .bxf-secs__cells, .bxf-secs__tier") ?? null;
    if (text) return [...sec.querySelectorAll(".bxf-srow > b, .bxf-srow__on, .bxf-sgroup, .bxf-slist__add")].find((e) => e.textContent.replace(/^\+/, "").trim() === text)?.closest(".bxf-srow, .bxf-sgroup, .bxf-slist__add") ?? null;
    return null;
  }

  function go({ sec, key = null, text = null, path = null } = {}) {
    const box = main();
    const el = sec ? root.querySelector(`[data-set-sec="${sec}"]`) : null;
    if (!el) { box?.scrollTo({ top: 0 }); return here(); }
    fold(el, true);
    const at = field(el, { key, text, path });
    (at ?? el).scrollIntoView({ block: at ? "center" : "start", behavior: calm() ? "auto" : "smooth" });
    if (at) {
      at.classList.add("is-hit");
      scope.timeout(() => at.classList.remove("is-hit"), FLASH_MS);
      if (path) ([...at.querySelectorAll("[data-path]")].find((e) => e.dataset.path === path) ?? at.querySelector("input, select"))?.focus({ preventScroll: true });
    }
    here();
  }

  /** The list marks the section being read (the last one at the end of the page). */
  function here() {
    const box = main();
    if (!box) return;
    const secs = [...box.querySelectorAll("[data-set-sec]")].filter((s) => !s.closest(".bxf-embedded") || s.classList.contains("is-shown"));
    const top = box.getBoundingClientRect().top + 70;
    const atEnd = box.scrollTop > 0 && box.scrollTop + box.clientHeight >= box.scrollHeight - 2;
    const now = atEnd ? secs.at(-1) : secs.filter((s) => s.getBoundingClientRect().top <= top).at(-1) ?? secs[0];
    for (const b of root.querySelectorAll("[data-set-go]")) b.classList.toggle("is-here", b.dataset.setGo === now?.dataset.setSec);
  }

  scope.listen(root, "click", (e) => {
    const t = e.target.closest?.("[data-set-toggle], [data-set-go]");
    if (!t || !root.contains(t)) return;
    if (t.dataset.setGo) return go({ sec: t.dataset.setGo });
    const sec = t.closest("[data-set-sec]");
    fold(sec, !sec.classList.contains("is-open"));
    here();
  });
  scope.listen(root, "scroll", (e) => { if (e.target === main()) here(); }, { capture: true, passive: true });
  return { go, here };
}
