import { rarityColorVar } from "../../core/rarity.mjs";

/**
 * GM Shortcut toolbox views (board 67 C + E, owner 2026-11-21). Pure.
 *
 * Related stacks / effects for one actor come from where they are used:
 *   on   – on the actor now                    self    – its own items and skills
 *   players – the player characters' items and skills   scene – other actors on this scene can put it on it
 * sources: [{ from: "self" | "players" | "scene", label, uuids: [effect template uuid] }]
 * → Map(uuid → { from: Set, sub }) (sub: the first place it was seen, "Aria's sword")
 */
export function relatedOf(onActor, sources) {
  const out = new Map();
  const add = (uuid, from, sub) => {
    const r = out.get(uuid) ?? { from: new Set(), sub: "" };
    r.from.add(from);
    if (!r.sub && sub) r.sub = sub;
    out.set(uuid, r);
  };
  for (const [uuid] of onActor) add(uuid, "on", "");
  for (const s of sources) for (const u of s.uuids) add(u, s.from, s.label);
  return out;
}

export const CHIPS = Object.freeze(["all", "on", "players", "self", "scene"]);

/**
 * The Give stack / Give effect panel (board 67 C).
 * s: { tab: "stacks" | "effects", query, chip }
 * templates: [{ uuid, name, img, rarity, stack: bool, max, line }] · onActor: Map(uuid → stacks) · related (relatedOf)
 * → { tabs, query, chips, related: [tile], all: [tile], allCount, noRelated, noMatch }
 * tile = { uuid, name, img, color, count, atMax, sub, line }
 */
export function giveView(s, { templates, onActor, related, L, F }) {
  const want = s.tab === "effects" ? (t) => !t.stack : (t) => t.stack;
  const words = String(s.query ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  const match = (t) => words.every((w) => t.name.toLowerCase().includes(w));
  const pool = templates.filter(want).sort((a, b) => a.name.localeCompare(b.name));
  const tile = (t) => {
    const count = onActor.get(t.uuid) ?? 0;
    return { uuid: t.uuid, name: t.name, img: t.img, color: rarityColorVar(t.rarity), count, atMax: t.stack && t.max > 0 && count >= t.max, sub: related.get(t.uuid)?.sub ?? "", line: t.line ?? "" };
  };
  const rel = pool.filter((t) => related.has(t.uuid));
  const count = (chip) => (chip === "all" ? rel.length : rel.filter((t) => related.get(t.uuid).from.has(chip)).length);
  const chip = CHIPS.includes(s.chip) && (s.chip === "all" || count(s.chip)) ? s.chip : "all";
  const relShown = rel.filter((t) => (chip === "all" || related.get(t.uuid).from.has(chip)) && match(t));
  const allShown = pool.filter(match);
  return {
    tabs: ["stacks", "effects"].map((id) => ({ id, label: L(`BUXA.GmShortcut.Tab.${id}`), on: id === (s.tab === "effects" ? "effects" : "stacks") })),
    query: s.query ?? "",
    searchHint: L(s.tab === "effects" ? "BUXA.GmShortcut.SearchEffects" : "BUXA.GmShortcut.SearchStacks"),
    chips: CHIPS.filter((c) => c === "all" || count(c)).map((c) => ({ id: c, label: c === "all" ? L("BUXA.GmShortcut.Chip.all") : F(`BUXA.GmShortcut.Chip.${c}`, { n: count(c) }), on: c === chip })),
    related: relShown.map(tile),
    all: allShown.map(tile),
    allCap: F(s.tab === "effects" ? "BUXA.GmShortcut.AllEffects" : "BUXA.GmShortcut.AllStacks", { n: pool.length }),
    noRelated: !rel.length, noMatch: words.length > 0 && !relShown.length && !allShown.length,
    none: !pool.length
  };
}

/**
 * Manage resources (board 67 E): every Buxa resource the actor has.
 * resources: progression state resources [{ id, label, color, value, max }] · icons: (id) → { src } | null
 * → [{ id, label, color, value, max, pct, icon }]
 */
export function resourcesView(resources, icon = () => null) {
  return (resources ?? []).map((r) => ({
    id: r.id, label: r.label, color: r.color || "#8c65c6", value: r.value, max: r.max,
    pct: r.max > 0 ? Math.round((r.value / r.max) * 100) : 0, icon: icon(r.id)?.src ?? ""
  }));
}

/** The amount typed in a resource row: a whole number, at least 1 (empty or bad → 1). */
export function amountOf(text) {
  const n = Math.round(Math.abs(Number(String(text ?? "").replace(",", "."))));
  return Number.isFinite(n) && n >= 1 ? Math.min(n, 1000000) : 1;
}

/**
 * Pin bars under tokens must not overlap (board 67 A): bars that would cover each other slide down.
 * boxes: [{ id, x, y, w, h }] in scene pixels → Map(id → extra y)
 */
export function spreadBars(boxes, gap = 4) {
  const placed = [];
  const out = new Map();
  for (const b of [...boxes].sort((p, q) => p.y - q.y || p.x - q.x)) {
    let y = b.y;
    for (let guard = 0; guard < 20; guard++) {
      const hit = placed.find((p) => b.x < p.x + p.w && b.x + b.w > p.x && y < p.y + p.h + gap && y + b.h + gap > p.y);
      if (!hit) break;
      y = hit.y + hit.h + gap;
    }
    placed.push({ ...b, y });
    out.set(b.id, y - b.y);
  }
  return out;
}
