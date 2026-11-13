import { rarityColorVar } from "../../core/rarity.mjs";
import { defaultCompartment, validateStorage, STORAGE_LIMITS, STORAGE_MODES } from "../../core/storage/storage.mjs";
import { isConnected } from "../../core/inventory/geometry.mjs";
import { openingOf, OPEN_WHO, KEY_THEN, KEY_MATCH } from "../../core/storage/opening.mjs";

/**
 * Configure → Storage (M6; design m5/ConfigStorage, board 25). The view is pure; `wireStorageConfig` turns clicks
 * into draft changes (nothing is saved until Save changes, like every other group).
 */
export function buildStorageView({ draft, selected, localize: L, format: F, users = [], itemChoices = [] }) {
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
    empty: !comps.length, problems,
    // Who can open it, keys (board 27). Only for a bag (at least one compartment).
    open: comps.length ? openingView(openingOf(draft.storage), { L, users, itemChoices }) : null
  };
}

function openingView(o, { L, users, itemChoices }) {
  const pick = (value) => itemChoices.map((c) => ({ ...c, on: c.value === value }));
  return {
    who: OPEN_WHO.map((v) => ({ value: v, label: L(`BUXA.Open.Who.${v}`), on: o.who === v })),
    choosing: o.who === "players",
    players: users.map((u) => ({ value: u.id, label: u.name, on: o.players.includes(u.id) })),
    needsKey: Boolean(o.key), keyName: o.key?.name ?? "", keyItems: pick(o.key?.uuid ?? null),
    match: KEY_MATCH.map((v) => ({ value: v, label: L(`BUXA.Open.Match.${v}`), on: (o.key?.match ?? "item") === v })),
    then: KEY_THEN.map((v) => ({ value: v, label: L(`BUXA.Open.Then.${v}`), on: o.then === v })),
    thenHint: L(`BUXA.Open.ThenHint.${o.then}`),
    turning: o.then === "turn", turnItems: pick(o.turnInto?.uuid ?? null),
    once: [{ value: "every", label: L("BUXA.Open.Every"), on: !o.once }, { value: "once", label: L("BUXA.Open.Once"), on: o.once }]
  };
}

/** Next free compartment id. */
const nextId = (comps) => { let n = comps.length + 1; while (comps.some((c) => c.id === `c${n}`)) n++; return `c${n}`; };

/**
 * Clicks and edits in the Storage group. o: { scope, get() → draft, set(draft), select(id), selected() }
 * Painting a cell out that would split the shape in two, or empty it, is refused with a short note (R41).
 */
export function wireStorageConfig(root, { scope, get, set, select, selected, warn, itemName = () => null }) {
  const comps = () => get().storage?.compartments ?? [];
  const update = (fn) => {
    const d = get();
    const list = comps().map((c) => (c.id === (selected() ?? comps()[0]?.id) ? fn(structuredClone(c)) : c));
    set({ ...d, storage: { ...d.storage, compartments: list } });
  };
  // Opening rules (board 27) live on the whole bag, not on one compartment.
  const setOpen = (fn) => { const d = get(); set({ ...d, storage: { ...d.storage, opening: fn(openingOf(d.storage)) } }); };
  const keyRef = (uuid, match) => (uuid ? { uuid, name: itemName(uuid) ?? "", match } : null);
  scope.listen(root, "click", (e) => {
    const o = e.target.closest?.("[data-op]");
    if (o) {
      const v = o.dataset.value;
      if (o.dataset.op === "who") setOpen((x) => ({ ...x, who: v }));
      else if (o.dataset.op === "player") setOpen((x) => ({ ...x, players: x.players.includes(v) ? x.players.filter((p) => p !== v) : [...x.players, v] }));
      else if (o.dataset.op === "needs") setOpen((x) => ({ ...x, key: v === "yes" ? (x.key ?? { uuid: "", name: "", match: "item" }) : null }));
      else if (o.dataset.op === "match") setOpen((x) => ({ ...x, key: x.key && { ...x.key, match: v } }));
      else if (o.dataset.op === "then") setOpen((x) => ({ ...x, then: v }));
      else if (o.dataset.op === "once") setOpen((x) => ({ ...x, once: v === "once" }));
      return;
    }
    const b = e.target.closest?.("[data-st]");
    if (!b) return;
    const act = b.dataset.st;
    const d = get();
    if (act === "add") {
      const list = comps();
      if (list.length >= STORAGE_LIMITS.compartments) return;
      const c = defaultCompartment(nextId(list), "", 4, 2);
      set({ ...d, storage: { ...d.storage, compartments: [...list, c] } });
      select(c.id);
    } else if (act === "pick") select(b.dataset.id);
    else if (act === "remove") {
      const list = comps().filter((c) => c.id !== b.dataset.id);
      set({ ...d, storage: list.length ? { ...d.storage, compartments: list } : undefined });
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
    const sel = e.target.closest?.("[data-op-item]");
    if (sel) {
      if (sel.dataset.opItem === "key") setOpen((x) => ({ ...x, key: sel.value ? keyRef(sel.value, x.key?.match ?? "item") : { uuid: "", name: "", match: x.key?.match ?? "item" } }));
      else setOpen((x) => ({ ...x, turnInto: sel.value ? { uuid: sel.value, name: itemName(sel.value) ?? "" } : null }));
      return;
    }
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
        // A smaller size that would cut the painted shape in two is refused (the GM's shape is never thrown away).
        if (!mask.length || !isConnected(mask)) { warn("BUXA.Store.Why.split"); return c; }
        return { ...c, cols, rows, mask };
      });
    }
  });
  // An item dragged from the Items directory onto the key (or "turns into") box.
  scope.listen(root, "dragover", (e) => { if (e.target.closest?.("[data-op-drop]")) e.preventDefault(); });
  scope.listen(root, "drop", (e) => {
    const zone = e.target.closest?.("[data-op-drop]");
    if (!zone) return;
    e.preventDefault();
    let data = null;
    try { data = JSON.parse(e.dataTransfer?.getData("text/plain") || "null"); } catch { data = null; }
    if (data?.type !== "Item" || typeof data.uuid !== "string") return;
    if (zone.dataset.opDrop === "key") setOpen((x) => ({ ...x, key: keyRef(data.uuid, x.key?.match ?? "item") }));
    else setOpen((x) => ({ ...x, turnInto: { uuid: data.uuid, name: itemName(data.uuid) ?? "" } }));
  });
}
