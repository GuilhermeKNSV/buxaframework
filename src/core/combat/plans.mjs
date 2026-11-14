import { isPlainObject } from "../deep.mjs";

/**
 * Encounter plans (board 52 B, owner 2026-11-14). Pure. Fights made ahead and saved with the world (GM only), kept
 * in tabs and folders; Start battle turns one into a native Combat (services/plans).
 *
 * state = { schemaVersion, tabs: [{ id, name }], folders: [{ id, name, tab, color }], plans: [plan] }   ("main" tab is built in)
 * plan  = { id, name, tab, folder: id | null, note, units: [unit] }
 * unit  = { id, actor: actorId | "party", hidden (starts hidden; off unless chosen, owner 2026-11-14), spots: [{ x, y }] }  one spot per copy, in grid
 *         squares of the formation board; the number of copies is spots.length.
 */
export const PLANS_VERSION = 1;
export const MAIN_TAB = "main";
export const PARTY = "party";
export const PLAN_LIMITS = Object.freeze({ tabs: 12, folders: 60, plans: 400, units: 40, copies: 20, name: 60, note: 2000, board: { w: 14, h: 10 } });

const ID = /^[A-Za-z0-9_-]{1,32}$/;
const str = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const int = (v, lo, hi, d) => (Number.isInteger(v) ? Math.min(hi, Math.max(lo, v)) : d);
const COLOR = /^#[0-9a-f]{6}$/i;

export const emptyPlans = () => ({ schemaVersion: PLANS_VERSION, tabs: [], folders: [], plans: [] });

function readUnit(u) {
  if (!isPlainObject(u) || !ID.test(u.id ?? "") || !(u.actor === PARTY || ID.test(u.actor ?? ""))) return null;
  const { w, h } = PLAN_LIMITS.board;
  const spots = (Array.isArray(u.spots) ? u.spots : []).filter(isPlainObject)
    .map((s) => ({ x: int(s.x, 0, w - 1, 0), y: int(s.y, 0, h - 1, 0) })).slice(0, PLAN_LIMITS.copies);
  if (!spots.length) return null;
  return { id: u.id, actor: u.actor, hidden: u.actor !== PARTY && u.hidden === true, spots };
}

function readPlan(p, tabs, folders) {
  if (!isPlainObject(p) || !ID.test(p.id ?? "")) return null;
  const tab = tabs.has(p.tab) ? p.tab : MAIN_TAB;
  const folder = folders.get(p.folder)?.tab === tab ? p.folder : null;
  const units = (Array.isArray(p.units) ? p.units : []).map(readUnit).filter(Boolean).slice(0, PLAN_LIMITS.units);
  return { id: p.id, name: str(p.name, PLAN_LIMITS.name) || "Plan", tab, folder, note: str(p.note, PLAN_LIMITS.note), units };
}

/** The stored plans, cleaned (ADR 0001: unknown version or shape → empty, never misread). */
export function readPlans(stored) {
  if (!isPlainObject(stored) || stored.schemaVersion !== PLANS_VERSION) return emptyPlans();
  const tabs = (Array.isArray(stored.tabs) ? stored.tabs : []).filter((t) => isPlainObject(t) && ID.test(t.id ?? "") && t.id !== MAIN_TAB)
    .map((t) => ({ id: t.id, name: str(t.name, PLAN_LIMITS.name) || "Tab" })).slice(0, PLAN_LIMITS.tabs);
  const tabIds = new Set([MAIN_TAB, ...tabs.map((t) => t.id)]);
  const folders = (Array.isArray(stored.folders) ? stored.folders : []).filter((f) => isPlainObject(f) && ID.test(f.id ?? ""))
    .map((f) => ({ id: f.id, name: str(f.name, PLAN_LIMITS.name) || "Folder", tab: tabIds.has(f.tab) ? f.tab : MAIN_TAB, color: COLOR.test(f.color ?? "") ? f.color : "" }))
    .slice(0, PLAN_LIMITS.folders);
  const byId = new Map(folders.map((f) => [f.id, f]));
  const plans = (Array.isArray(stored.plans) ? stored.plans : []).map((p) => readPlan(p, tabIds, byId)).filter(Boolean).slice(0, PLAN_LIMITS.plans);
  return { schemaVersion: PLANS_VERSION, tabs, folders, plans };
}

/** The first free square of the board, row by row from near the middle-left (new copies land beside the others). */
export function freeSpot(taken, near = null) {
  const { w, h } = PLAN_LIMITS.board;
  const used = new Set(taken.map((s) => `${s.x},${s.y}`));
  const start = near ?? { x: 4, y: Math.floor(h / 2) };
  for (let r = 0; r < Math.max(w, h); r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = start.x + dx;
        const y = start.y + dy;
        if (x >= 0 && y >= 0 && x < w && y < h && !used.has(`${x},${y}`)) return { x, y };
      }
    }
  }
  return null;
}

const spotsOf = (plan) => plan.units.flatMap((u) => u.spots);

/**
 * One change. → { ok, plans } | { ok: false, reason }
 * a: { type: "addTab", id, name } | { type: "renameTab", id, name } | { type: "removeTab", id }
 *  | { type: "addFolder", id, name, tab } | { type: "renameFolder", id, name } | { type: "removeFolder", id }
 *  | { type: "addPlan", id, name, tab, folder } | { type: "renamePlan", id, name } | { type: "removePlan", id }
 *  | { type: "duplicatePlan", from, id, name } | { type: "movePlan", id, tab, folder } | { type: "note", id, value }
 *  | { type: "addUnit", plan, id, actor } (an actor already in the plan gets one more copy instead)
 *  | { type: "copies", plan, unit, n } | { type: "hidden", plan, unit, value } | { type: "removeUnit", plan, unit }
 *  | { type: "moveSpot", plan, unit, index, x, y } (onto another copy: the two trade places)
 *  | { type: "reorder", plan, unit, to }
 */
export function applyPlans(stored, a) {
  const s = readPlans(stored);
  const plans = s.plans.map((p) => ({ ...p, units: p.units.map((u) => ({ ...u, spots: u.spots.map((x) => ({ ...x })) })) }));
  const tabs = s.tabs.map((t) => ({ ...t }));
  const folders = s.folders.map((f) => ({ ...f }));
  const out = () => ({ ok: true, plans: readPlans({ schemaVersion: PLANS_VERSION, tabs, folders, plans }) });
  const fail = (reason) => ({ ok: false, reason });
  const plan = plans.find((p) => p.id === (a.plan ?? a.id));
  const unit = plan?.units.find((u) => u.id === a.unit);
  const newId = (id, list) => ID.test(id ?? "") && !list.some((x) => x.id === id);

  switch (a.type) {
    case "addTab":
      if (tabs.length >= PLAN_LIMITS.tabs) return fail("full");
      if (!newId(a.id, tabs) || a.id === MAIN_TAB) return fail("bad-id");
      tabs.push({ id: a.id, name: str(a.name, PLAN_LIMITS.name) || "Tab" });
      return out();
    case "renameTab": { const t = tabs.find((x) => x.id === a.id); if (!t) return fail("missing"); t.name = str(a.name, PLAN_LIMITS.name) || t.name; return out(); }
    case "removeTab": {
      if (!tabs.some((x) => x.id === a.id)) return fail("missing");
      // Its folders and plans move to the main tab; nothing is lost.
      for (const f of folders) if (f.tab === a.id) f.tab = MAIN_TAB;
      for (const p of plans) if (p.tab === a.id) p.tab = MAIN_TAB;
      tabs.splice(tabs.findIndex((x) => x.id === a.id), 1);
      return out();
    }
    case "addFolder":
      if (folders.length >= PLAN_LIMITS.folders) return fail("full");
      if (!newId(a.id, folders)) return fail("bad-id");
      folders.push({ id: a.id, name: str(a.name, PLAN_LIMITS.name) || "Folder", tab: a.tab ?? MAIN_TAB, color: COLOR.test(a.color ?? "") ? a.color : "" });
      return out();
    case "renameFolder": { const f = folders.find((x) => x.id === a.id); if (!f) return fail("missing"); f.name = str(a.name, PLAN_LIMITS.name) || f.name; return out(); }
    case "removeFolder": {
      if (!folders.some((x) => x.id === a.id)) return fail("missing");
      for (const p of plans) if (p.folder === a.id) p.folder = null;
      folders.splice(folders.findIndex((x) => x.id === a.id), 1);
      return out();
    }
    case "addPlan":
      if (plans.length >= PLAN_LIMITS.plans) return fail("full");
      if (!newId(a.id, plans)) return fail("bad-id");
      plans.push({ id: a.id, name: str(a.name, PLAN_LIMITS.name) || "Plan", tab: a.tab ?? MAIN_TAB, folder: a.folder ?? null, note: "", units: [] });
      return out();
    case "renamePlan": if (!plan) return fail("missing"); plan.name = str(a.name, PLAN_LIMITS.name) || plan.name; return out();
    case "removePlan": if (!plan) return fail("missing"); plans.splice(plans.indexOf(plan), 1); return out();
    case "duplicatePlan": {
      const from = plans.find((p) => p.id === a.from);
      if (!from) return fail("missing");
      if (plans.length >= PLAN_LIMITS.plans) return fail("full");
      if (!newId(a.id, plans)) return fail("bad-id");
      plans.splice(plans.indexOf(from) + 1, 0, { ...structuredClone(from), id: a.id, name: str(a.name, PLAN_LIMITS.name) || `${from.name} (2)` });
      return out();
    }
    case "movePlan": if (!plan) return fail("missing"); plan.tab = a.tab ?? MAIN_TAB; plan.folder = a.folder ?? null; return out();
    case "note": if (!plan) return fail("missing"); plan.note = str(a.value, PLAN_LIMITS.note); return out();
    case "addUnit": {
      if (!plan) return fail("missing");
      if (!(a.actor === PARTY || ID.test(a.actor ?? ""))) return fail("bad-actor");
      const same = plan.units.find((u) => u.actor === a.actor);
      if (same) {
        if (a.actor === PARTY || same.spots.length >= PLAN_LIMITS.copies) return fail("full");
        const spot = freeSpot(spotsOf(plan), same.spots.at(-1));
        if (!spot) return fail("board-full");
        same.spots.push(spot);
        return out();
      }
      if (plan.units.length >= PLAN_LIMITS.units) return fail("full");
      if (!newId(a.id, plan.units)) return fail("bad-id");
      const spot = freeSpot(spotsOf(plan), a.actor === PARTY ? { x: 1, y: Math.floor(PLAN_LIMITS.board.h / 2) } : null);
      if (!spot) return fail("board-full");
      plan.units.push({ id: a.id, actor: a.actor, hidden: false, spots: [spot] });
      return out();
    }
    case "copies": {
      if (!unit) return fail("missing");
      if (unit.actor === PARTY) return fail("party");
      const n = int(a.n, 1, PLAN_LIMITS.copies, unit.spots.length);
      while (unit.spots.length > n) unit.spots.pop();
      while (unit.spots.length < n) {
        const spot = freeSpot(spotsOf(plan), unit.spots.at(-1));
        if (!spot) return fail("board-full");
        unit.spots.push(spot);
      }
      return out();
    }
    case "hidden": if (!unit) return fail("missing"); unit.hidden = a.value === true; return out();
    case "removeUnit": if (!unit) return fail("missing"); plan.units.splice(plan.units.indexOf(unit), 1); return out();
    case "moveSpot": {
      const spot = unit?.spots[a.index];
      if (!spot) return fail("missing");
      const { w, h } = PLAN_LIMITS.board;
      const to = { x: int(a.x, 0, w - 1, spot.x), y: int(a.y, 0, h - 1, spot.y) };
      // Onto another copy: the two trade places.
      for (const u of plan.units) for (const o of u.spots) if (o !== spot && o.x === to.x && o.y === to.y) { o.x = spot.x; o.y = spot.y; }
      spot.x = to.x;
      spot.y = to.y;
      return out();
    }
    case "reorder": {
      if (!unit) return fail("missing");
      const i = plan.units.indexOf(unit);
      plan.units.splice(i, 1);
      plan.units.splice(int(a.to, 0, plan.units.length, i), 0, unit);
      return out();
    }
    default: return fail("unknown");
  }
}

/**
 * What a plan brings into battle. party: the player characters' ids. → [{ actorId, copy, of, hidden, dx, dy }]
 * (dx, dy: grid squares from the formation's first square, top-left). The party's single spot is the first
 * character's; the others take the next free squares beside it.
 */
export function battleUnits(plan, party = []) {
  const taken = plan.units.flatMap((u) => u.spots);
  const out = [];
  for (const u of plan.units) {
    if (u.actor === PARTY) {
      party.forEach((actorId, i) => {
        const spot = i === 0 ? u.spots[0] : freeSpot(taken, u.spots[0]) ?? u.spots[0];
        if (i > 0) taken.push(spot);
        out.push({ actorId, copy: 1, of: 1, hidden: false, party: true, x: spot.x, y: spot.y });
      });
      continue;
    }
    u.spots.forEach((s, i) => out.push({ actorId: u.actor, copy: i + 1, of: u.spots.length, hidden: u.hidden, party: false, x: s.x, y: s.y }));
  }
  const minX = out.length ? Math.min(...out.map((o) => o.x)) : 0;
  const minY = out.length ? Math.min(...out.map((o) => o.y)) : 0;
  return out.map(({ x, y, ...o }) => ({ ...o, dx: x - minX, dy: y - minY }));
}

/** A copy's name in battle: "Goblin" when alone, "Goblin 2" among several. */
export const copyName = (name, copy, of) => (of > 1 ? `${name} ${copy}` : name);
