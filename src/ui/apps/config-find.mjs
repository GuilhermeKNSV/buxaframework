/**
 * Configure → Find a setting (board 84 A, owner 2026-11-27). Reads the labels already in the window (every panel is
 * rendered, only one is shown), lists matches as "Section › Setting", and jumps there: opens the section, scrolls the
 * setting into view and flashes it. Ctrl F in the window focuses the box; Enter takes the first match; Esc clears.
 */
const LABELS = ".bxf-field > span:first-child, .bxf-card2__title, .bxf-config__subhead, h3, .bxf-switchrow > span:first-child";
const norm = (t) => String(t ?? "").toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/\s+/g, " ").trim();

/** Pure: index rows → the best matches for a query (every word must appear). */
export function findSettings(rows, query, max = 8) {
  const words = norm(query).split(" ").filter(Boolean);
  if (!words.length) return [];
  const hits = rows.filter((r) => words.every((w) => norm(`${r.section} ${r.label}`).includes(w)));
  const starts = (r) => (norm(r.label).startsWith(words[0]) ? 0 : 1);
  return hits.sort((a, b) => starts(a) - starts(b)).slice(0, max);
}

export function wireConfigFind(root, scope, { L }) {
  const input = () => root.querySelector("[data-cfg-find]");
  const box = () => root.querySelector("[data-cfg-find-res]");
  let rows = [];

  function index() {
    const nameOf = (tab) => root.querySelector(`.bxf-config__nav [data-bxf-tab="${tab}"] b`)?.textContent?.trim() ?? "";
    rows = [];
    for (const panel of root.querySelectorAll(".bxf-config__panel[data-bxf-tab]")) {
      for (const el of panel.querySelectorAll(LABELS)) {
        const label = el.textContent?.trim();
        if (!label || label.length > 60) continue;
        // Inside the shared Function panel, the part it sits in decides which entry opens it.
        const part = el.closest(".bxf-fn-dice, .bxf-fn-cost, .bxf-fn-bonuses, .bxf-fn-stacks, .bxf-fn-effects");
        const tab = part ? `fn-${{ "bxf-fn-dice": "dice", "bxf-fn-cost": "cost", "bxf-fn-bonuses": "bonuses", "bxf-fn-stacks": "stacks", "bxf-fn-effects": "powers" }[[...part.classList].find((c) => c.startsWith("bxf-fn-"))]}` : panel.dataset.bxfTab;
        rows.push({ tab, section: nameOf(tab), label, el });
      }
    }
  }

  function show(q) {
    const b = box();
    if (!b) return;
    if (!q.trim()) { b.hidden = true; b.replaceChildren(); return; }
    if (!rows.length || !rows[0].el.isConnected) index();
    const hits = findSettings(rows, q);
    b.hidden = false;
    b.replaceChildren(...(hits.length ? hits.map((h, i) => {
      const btn = root.ownerDocument.createElement("button");
      btn.type = "button";
      btn.className = "bxf-cfgfind__row";
      btn.dataset.i = String(i);
      const s = root.ownerDocument.createElement("b");
      s.textContent = h.section;
      btn.append(s, ` › ${h.label}`);
      btn.addEventListener("click", () => go(h));
      return btn;
    }) : [Object.assign(root.ownerDocument.createElement("span"), { className: "bxf-cfgfind__none", textContent: L("BUXA.Config.Nav.noMatch") })]));
    b.bxfHits = hits;
  }

  function go(h) {
    root.querySelector(`.bxf-config__nav [data-bxf-tab="${h.tab}"]`)?.click();
    const i = input();
    if (i) i.value = "";
    show("");
    requestAnimationFrame(() => {
      const el = h.el.isConnected ? h.el : null;
      const target = el?.closest(".bxf-field, .bxf-card2, .bxf-switchrow") ?? el;
      target?.scrollIntoView({ block: "center", behavior: "smooth" });
      target?.classList.add("bxf-cfgfind__flash");
      setTimeout(() => target?.classList.remove("bxf-cfgfind__flash"), 1400);
    });
  }

  scope.listen(root, "input", (e) => { if (e.target.matches?.("[data-cfg-find]")) { rows = []; show(e.target.value); } });
  // Board 116 A: a category opens its first used page, else its first page.
  scope.listen(root, "click", (e) => {
    const cat = e.target.closest?.("[data-cfg-cat]")?.dataset.cfgCat;
    if (!cat) return;
    const pages = [...root.querySelectorAll(`.bxf-config__nav [data-cat="${cat}"][data-bxf-tab]`)];
    (pages.find((p) => p.classList.contains("is-used")) ?? pages[0])?.click();
  });
  scope.listen(root, "keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") { e.preventDefault(); input()?.focus(); input()?.select(); return; }
    if (!e.target.matches?.("[data-cfg-find]")) return;
    if (e.key === "Enter") { e.preventDefault(); const h = box()?.bxfHits?.[0]; if (h) go(h); }
    if (e.key === "Escape") { e.target.value = ""; show(""); }
  });
}
