/**
 * Configure → Find a setting (board 84 A, owner 2026-11-27). Reads the names already in the window (every page is
 * rendered, folded sections too), lists matches as "Section › Setting", and jumps there. Ctrl F in the window focuses
 * the box; the arrows pick, Enter opens, Esc clears.
 */
const LABELS = [
  ".bxf-trow__title", ".bxf-card2__title", ".bxf-field > span:first-child", ".bxf-switchrow > span:first-child", ".bxf-config__subhead", ".bxf-csec__cap",
  ".bxf-formc__lbl", ".bxf-sumrow > span", ".bxf-sumcfg__cap", ".bxf-plus__name", ".bxf-plus__lbl", ".bxf-eqc__cap", ".bxf-store__k", ".bxf-evc__lbl",
  ".bxf-look__lbl", ".bxf-stkrow__k", ".bxf-dnag__k", ".bxf-looks__slide > span", ".bxf-shape__slide > span", ".bxf-pairsw > span:last-child",
  ".bxf-att__new", ".bxf-addrow", ".bxf-grp__add", "input[aria-label]", "select[aria-label]", "textarea[aria-label]"
].join(",");
const norm = (t) => String(t ?? "").toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/\s+/g, " ").trim();

/** Pure: index rows → the best matches for a query (every word must appear). */
export function findSettings(rows, query, max = 8) {
  const words = norm(query).split(" ").filter(Boolean);
  if (!words.length) return [];
  const hits = rows.filter((r) => words.every((w) => norm(`${r.section} ${r.label} ${r.words ?? ""}`).includes(w)));
  // A setting called what was typed, then one holding it, then the ones that only sit in a section with that name.
  const rank = (r) => { const l = norm(r.label); return l.startsWith(words[0]) ? 0 : words.every((w) => l.includes(w)) ? 1 : 2; };
  return hits.sort((a, b) => rank(a) - rank(b)).slice(0, max);
}

/** go(section, { el }): config-window's jump. */
export function wireConfigFind(root, scope, { L, go }) {
  const input = () => root.querySelector("[data-cfg-find]");
  const box = () => root.querySelector("[data-cfg-find-res]");
  let rows = [], at = 0;

  function index() {
    rows = [];
    const seen = new Set();
    // words: what a section holds once it is switched on, so "rest" finds Charges on an item without charges.
    const add = (tab, section, label, el, words = "") => {
      const key = `${tab}|${norm(label)}`;
      if (!label || label.length < 3 || label.length > 60 || seen.has(key)) return;
      seen.add(key);
      rows.push({ tab, section, label, el, words: words.startsWith("BUXA.") ? "" : words });
    };
    for (const sec of root.querySelectorAll("[data-cfg-sec]")) {
      const page = sec.closest(".bxf-config__panel")?.querySelector(".bxf-config__title")?.textContent?.trim() ?? "";
      const name = sec.querySelector(".bxf-csec__head b")?.textContent?.trim() ?? "";
      const tab = sec.dataset.cfgSec;
      add(tab, page, name || page, null, L(`BUXA.Config.Words.${tab}`));
      for (const el of sec.querySelectorAll(LABELS)) add(tab, name || page, (el.matches("input, select, textarea") ? el.getAttribute("aria-label") : el.firstChild?.nodeType === 3 && el.children.length ? el.firstChild.textContent : el.textContent)?.replace(/^[+＋]\s*/, "").trim(), el);
    }
  }

  function mark() {
    box()?.querySelectorAll(".bxf-cfgfind__row").forEach((b, i) => b.classList.toggle("is-on", i === at));
  }

  function show(q) {
    const b = box();
    if (!b) return;
    at = 0;
    if (!q.trim()) { b.hidden = true; b.replaceChildren(); b.bxfHits = []; return; }
    if (!rows.length || !root.contains(rows.find((r) => r.el)?.el ?? null)) index();
    const hits = findSettings(rows, q);
    b.hidden = false;
    b.replaceChildren(...(hits.length ? hits.map((h) => {
      const btn = root.ownerDocument.createElement("button");
      btn.type = "button";
      btn.className = "bxf-cfgfind__row";
      const s = root.ownerDocument.createElement("small");
      s.textContent = h.section;
      btn.append(h.label, s);
      btn.addEventListener("click", () => pick(h));
      return btn;
    }) : [Object.assign(root.ownerDocument.createElement("span"), { className: "bxf-cfgfind__none", textContent: L("BUXA.Config.Nav.noMatch") })]));
    b.bxfHits = hits;
    mark();
  }

  function pick(h) {
    const i = input();
    if (i) i.value = "";
    show("");
    go(h.tab, { el: h.el?.isConnected ? h.el : null });
  }

  scope.listen(root, "input", (e) => { if (e.target.matches?.("[data-cfg-find]")) { rows = []; show(e.target.value); } });
  // A click anywhere else closes the list.
  scope.listen(root, "pointerdown", (e) => { if (!box()?.hidden && !e.target.closest?.(".bxf-cfgfind")) show(""); });
  // Ctrl F also works right after a click that left nothing focused, while this is the front window.
  const doc = root.ownerDocument;
  scope.listen(doc, "keydown", (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== "f") return;
    const front = doc.activeElement === doc.body && doc.defaultView?.ui?.activeWindow?.element === root;
    if (!front && !root.contains(e.target)) return;
    e.preventDefault(); input()?.focus(); input()?.select();
  });
  scope.listen(root, "keydown", (e) => {
    if (!e.target.matches?.("[data-cfg-find]")) return;
    const hits = box()?.bxfHits ?? [];
    if (e.key === "Enter") { e.preventDefault(); if (hits[at]) pick(hits[at]); }
    if (hits.length && (e.key === "ArrowDown" || e.key === "ArrowUp")) { e.preventDefault(); at = (at + (e.key === "ArrowDown" ? 1 : -1) + hits.length) % hits.length; mark(); }
    // Esc empties the box first; only an empty box lets Esc close the window.
    if (e.key === "Escape" && e.target.value) { e.preventDefault(); e.stopPropagation(); e.target.value = ""; show(""); }
  });
}
