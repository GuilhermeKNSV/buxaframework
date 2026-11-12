import { rarityColorVar } from "../../core/rarity.mjs";
import { defaultCompartment, validateStorage, STORAGE_LIMITS, STORAGE_MODES } from "../../core/storage/storage.mjs";
import { isConnected } from "../../core/inventory/geometry.mjs";

/**
 * Configure → Storage (M6; design m5/ConfigStorage, board 25). The view is pure; `wireStorageConfig` turns clicks
 * into draft changes (nothing is saved until Save changes, like every other group).
 */
export function buildStorageView({ draft, selected, localize: L, format: F }) {
  const comps = draft.storage?.compartments ?? [];
  const sel = comps.find((c) => c.id === selected) ?? comps[0] ?? null;
  const problems = [];
  validateStorage(draft.storage, (f, m) => problems.push(`${f}: ${m}`));
  const mask = new Set((sel?.mask ?? []).map(([x, y]) => `${x},${y}`));
  return {
    count: F("BUXA.Store.Count", { n: comps.length, max: STORAGE_LIMITS.compartments }), full: comps.length >= STORAGE_LIMITS.compartments,
    rows: comps.map((c) => ({ id: c.id, label: c.label || L("BUXA.Bag.Unnamed"), on: c === sel, line: F("BUXA.Store.Line", { w: c.cols, h: c.rows, mode: L(`BUXA.Store.Mode.${c.mode}`), n: c.mask.length }) })),
    sel: sel && {
      id: sel.id, label: sel.label, cols: sel.cols, rows: sel.rows, max: STORAGE_LIMITS.side,
      modes: STORAGE_MODES.map((m) => ({ value: m, label: L(`BUXA.Store.Mode.${m}`), on: sel.mode === m })),
      used: F("BUXA.Store.Used", { n: sel.mask.length, of: sel.cols * sel.rows }),
      cells: Array.from({ length: sel.rows }, (_, y) => Array.from({ length: sel.cols }, (_, x) => ({ x, y, on: mask.has(`${x},${y}`) }))).flat(),
      styles: ["item", "neutral", "custom"].map((s) => ({ value: s, label: L(`BUXA.Store.Look.${s}`), on: sel.look.style === s })),
      custom: sel.look.style === "custom", color: sel.look.color || "#55c86a", border: sel.look.border, background: sel.look.background
    },
    color: rarityColorVar(draft.rarity ?? "common"),
    empty: !comps.length, problems
  };
}

/** Next free compartment id. */
const nextId = (comps) => { let n = comps.length + 1; while (comps.some((c) => c.id === `c${n}`)) n++; return `c${n}`; };

/**
 * Clicks and edits in the Storage group. o: { scope, get() → draft, set(draft), select(id), selected() }
 * Painting a cell out that would split the shape in two, or empty it, is refused with a short note (R41).
 */
export function wireStorageConfig(root, { scope, get, set, select, selected, warn }) {
  const comps = () => get().storage?.compartments ?? [];
  const update = (fn) => {
    const d = get();
    const list = comps().map((c) => (c.id === (selected() ?? comps()[0]?.id) ? fn(structuredClone(c)) : c));
    set({ ...d, storage: { compartments: list } });
  };
  scope.listen(root, "click", (e) => {
    const b = e.target.closest?.("[data-st]");
    if (!b) return;
    const act = b.dataset.st;
    const d = get();
    if (act === "add") {
      const list = comps();
      if (list.length >= STORAGE_LIMITS.compartments) return;
      const c = defaultCompartment(nextId(list), "", 4, 2);
      set({ ...d, storage: { compartments: [...list, c] } });
      select(c.id);
    } else if (act === "pick") select(b.dataset.id);
    else if (act === "remove") {
      const list = comps().filter((c) => c.id !== b.dataset.id);
      set({ ...d, storage: list.length ? { compartments: list } : undefined });
      select(list[0]?.id ?? null);
    } else if (act === "mode") update((c) => ({ ...c, mode: b.dataset.value }));
    else if (act === "style") update((c) => ({ ...c, look: { ...c.look, style: b.dataset.value } }));
    else if (act === "fill") update((c) => ({ ...c, mask: Array.from({ length: c.rows * c.cols }, (_, i) => [i % c.cols, Math.floor(i / c.cols)]) }));
    else if (act === "cell") {
      const x = Number(b.dataset.x);
      const y = Number(b.dataset.y);
      update((c) => {
        const on = c.mask.some(([mx, my]) => mx === x && my === y);
        const mask = on ? c.mask.filter(([mx, my]) => !(mx === x && my === y)) : [...c.mask, [x, y]];
        if (!mask.length) { warn("BUXA.Store.Why.empty"); return c; }
        if (!isConnected(mask)) { warn("BUXA.Store.Why.split"); return c; }
        return { ...c, mask };
      });
    }
  });
  scope.listen(root, "change", (e) => {
    const el = e.target.closest?.("[data-st-field]");
    if (!el) return;
    const f = el.dataset.stField;
    if (f === "label") update((c) => ({ ...c, label: el.value.slice(0, STORAGE_LIMITS.label) }));
    if (f === "border" || f === "background") update((c) => ({ ...c, look: { ...c.look, [f]: el.checked } }));
    if (f === "color") update((c) => ({ ...c, look: { ...c.look, color: el.value } }));
    if (f === "cols" || f === "rows") {
      const v = Math.max(1, Math.min(STORAGE_LIMITS.side, Math.trunc(Number(el.value)) || 1));
      // Resizing keeps the painted shape where it still fits; new cells start painted (R41).
      update((c) => {
        const cols = f === "cols" ? v : c.cols;
        const rows = f === "rows" ? v : c.rows;
        const keep = c.mask.filter(([x, y]) => x < cols && y < rows);
        const add = [];
        for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) if (x >= c.cols || y >= c.rows) add.push([x, y]);
        const mask = [...keep, ...add];
        return { ...c, cols, rows, mask: mask.length && isConnected(mask) ? mask : [[0, 0]] };
      });
    }
  });
}
