import { isPlainObject } from "../deep.mjs";

/**
 * The shared Party Sheet (board 64, owner 2026-11-16). Pure. Stored on the hidden party actor (flag `party`):
 * { schemaVersion, name, img, color, storage: { columns, rows },
 *   groups: [group],                       the People tab's own groups ("Players" is automatic, never stored)
 *   subtabs: [{ id, name, kind: "normal" | "advanced", hidden, groups: [group], rows: [row] }],
 *   trees: [{ treeId, spend, spenders, rewards, receivers, refunds }] }
 * group = { id, name, color, size: "sm" | "md" | "lg", hidden, actors: [actorUuid] }
 * row   = { actor: actorUuid, slots: [itemUuid] }   (advanced subtab: what an NPC offers)
 * spend: "all" | "gm" | "chosen" (spenders: actor ids) · rewards: "party" | "learner" | "chosen" (receivers: actor ids)
 */
export const PARTY_VERSION = 1;
export const PARTY_LIMITS = Object.freeze({ columns: [2, 20], rows: [0, 40], groups: 30, subtabs: 12, actors: 60, rows2: 40, slots: 12, trees: 20, name: 60 });
export const GROUP_SIZES = Object.freeze(["sm", "md", "lg"]);
export const SUBTAB_KINDS = Object.freeze(["normal", "advanced"]);
export const SPEND = Object.freeze(["all", "gm", "chosen"]);
export const REWARDS = Object.freeze(["party", "learner", "chosen"]);

const ID = /^[A-Za-z0-9_-]{1,32}$/;
const str = (v, max = PARTY_LIMITS.name) => (typeof v === "string" ? v.slice(0, max) : "");
const color = (v, def) => (typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v) ? v : def);
const int = (v, [lo, hi], def) => (Number.isInteger(v) && v >= lo && v <= hi ? v : def);
const uuids = (v, max) => [...new Set((Array.isArray(v) ? v : []).filter((x) => typeof x === "string" && x && x.length <= 300))].slice(0, max);
const ids = (v, max = 60) => [...new Set((Array.isArray(v) ? v : []).filter((x) => typeof x === "string" && ID.test(x)))].slice(0, max);
const pick = (v, list, def) => (list.includes(v) ? v : def);

export function defaultParty(name = "The Party") {
  return { schemaVersion: PARTY_VERSION, name, img: "", color: "#d9b25a", storage: { columns: 10, rows: 0 }, groups: [], subtabs: [], trees: [] };
}

export function readGroup(g) {
  if (!isPlainObject(g) || !ID.test(g.id ?? "")) return null;
  return { id: g.id, name: str(g.name) || "Group", color: color(g.color, "#7cc8ff"), size: pick(g.size, GROUP_SIZES, "md"), hidden: g.hidden === true, actors: uuids(g.actors, PARTY_LIMITS.actors) };
}

function readRow(r) {
  if (!isPlainObject(r) || typeof r.actor !== "string" || !r.actor) return null;
  return { actor: r.actor.slice(0, 300), slots: uuids(r.slots, PARTY_LIMITS.slots) };
}

function readSubtab(s) {
  if (!isPlainObject(s) || !ID.test(s.id ?? "")) return null;
  const rows = (Array.isArray(s.rows) ? s.rows : []).map(readRow).filter(Boolean);
  return {
    id: s.id, name: str(s.name) || "Subtab", kind: pick(s.kind, SUBTAB_KINDS, "normal"), hidden: s.hidden === true,
    groups: (Array.isArray(s.groups) ? s.groups : []).map(readGroup).filter(Boolean).slice(0, PARTY_LIMITS.groups),
    rows: rows.filter((r, i) => rows.findIndex((x) => x.actor === r.actor) === i).slice(0, PARTY_LIMITS.rows2)
  };
}

export function readTreeRules(t) {
  if (!isPlainObject(t) || typeof t.treeId !== "string" || !t.treeId) return null;
  return { treeId: t.treeId.slice(0, 64), spend: pick(t.spend, SPEND, "all"), spenders: ids(t.spenders), rewards: pick(t.rewards, REWARDS, "party"), receivers: ids(t.receivers), refunds: t.refunds === true };
}

/** The party flag, cleaned (unknown version → null: the caller starts from defaultParty). */
export function readParty(flag) {
  if (!isPlainObject(flag) || flag.schemaVersion !== PARTY_VERSION) return null;
  const d = defaultParty();
  const st = isPlainObject(flag.storage) ? flag.storage : {};
  const trees = (Array.isArray(flag.trees) ? flag.trees : []).map(readTreeRules).filter(Boolean);
  return {
    schemaVersion: PARTY_VERSION, name: str(flag.name) || d.name, img: str(flag.img, 400), color: color(flag.color, d.color),
    storage: { columns: int(st.columns, PARTY_LIMITS.columns, d.storage.columns), rows: int(st.rows, PARTY_LIMITS.rows, d.storage.rows) },
    groups: (Array.isArray(flag.groups) ? flag.groups : []).map(readGroup).filter(Boolean).slice(0, PARTY_LIMITS.groups),
    subtabs: (Array.isArray(flag.subtabs) ? flag.subtabs : []).map(readSubtab).filter(Boolean).slice(0, PARTY_LIMITS.subtabs),
    trees: trees.filter((t, i) => trees.findIndex((x) => x.treeId === t.treeId) === i).slice(0, PARTY_LIMITS.trees)
  };
}

/** The inventory settings for the party actor: the world's, with the GM's columns × rows (one item per square in simple mode). */
export const partyInventoryConfig = (world, party) => ({ ...world, columns: party.storage.columns, rows: party.storage.rows, slots: party.storage.columns * party.storage.rows });

// --- edits (pure: each returns a new party) ------------------------------------------------------------------------
const where = (party, subtabId) => (subtabId ? party.subtabs.find((s) => s.id === subtabId) : party);
function withGroups(party, subtabId, fn) {
  if (!subtabId) return { ...party, groups: fn(party.groups) };
  return { ...party, subtabs: party.subtabs.map((s) => (s.id === subtabId ? { ...s, groups: fn(s.groups) } : s)) };
}

export const addGroup = (party, group, subtabId = null) => ((where(party, subtabId)?.groups.length ?? PARTY_LIMITS.groups) >= PARTY_LIMITS.groups ? party : withGroups(party, subtabId, (gs) => [...gs, readGroup(group)].filter(Boolean)));
export const patchGroup = (party, id, patch, subtabId = null) => withGroups(party, subtabId, (gs) => gs.map((g) => (g.id === id ? readGroup({ ...g, ...patch }) ?? g : g)));
export const removeGroup = (party, id, subtabId = null) => withGroups(party, subtabId, (gs) => gs.filter((g) => g.id !== id));
export const moveGroup = (party, id, dir, subtabId = null) => withGroups(party, subtabId, (gs) => {
  const i = gs.findIndex((g) => g.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= gs.length) return gs;
  const out = [...gs];
  [out[i], out[j]] = [out[j], out[i]];
  return out;
});
/** Put an actor in a group (once per group; it may also sit in other groups). */
export const addActor = (party, groupId, uuid, subtabId = null) => withGroups(party, subtabId, (gs) => gs.map((g) => (g.id === groupId && !g.actors.includes(uuid) && g.actors.length < PARTY_LIMITS.actors ? { ...g, actors: [...g.actors, uuid] } : g)));
export const removeActor = (party, groupId, uuid, subtabId = null) => withGroups(party, subtabId, (gs) => gs.map((g) => (g.id === groupId ? { ...g, actors: g.actors.filter((a) => a !== uuid) } : g)));

export const addSubtab = (party, sub) => (party.subtabs.length >= PARTY_LIMITS.subtabs ? party : { ...party, subtabs: [...party.subtabs, readSubtab({ groups: [], rows: [], ...sub })].filter(Boolean) });
export const patchSubtab = (party, id, patch) => ({ ...party, subtabs: party.subtabs.map((s) => (s.id === id ? readSubtab({ ...s, ...patch }) ?? s : s)) });
export const removeSubtab = (party, id) => ({ ...party, subtabs: party.subtabs.filter((s) => s.id !== id) });

const withRows = (party, subtabId, fn) => ({ ...party, subtabs: party.subtabs.map((s) => (s.id === subtabId ? { ...s, rows: fn(s.rows) } : s)) });
export const addRow = (party, subtabId, uuid) => withRows(party, subtabId, (rs) => (rs.some((r) => r.actor === uuid) || rs.length >= PARTY_LIMITS.rows2 ? rs : [...rs, { actor: uuid, slots: [] }]));
export const removeRow = (party, subtabId, uuid) => withRows(party, subtabId, (rs) => rs.filter((r) => r.actor !== uuid));
export const addSlot = (party, subtabId, actorUuid, itemUuid) => withRows(party, subtabId, (rs) => rs.map((r) => (r.actor === actorUuid && !r.slots.includes(itemUuid) && r.slots.length < PARTY_LIMITS.slots ? { ...r, slots: [...r.slots, itemUuid] } : r)));
export const removeSlot = (party, subtabId, actorUuid, itemUuid) => withRows(party, subtabId, (rs) => rs.map((r) => (r.actor === actorUuid ? { ...r, slots: r.slots.filter((s) => s !== itemUuid) } : r)));

export const setTreeRules = (party, treeId, patch) => {
  const has = party.trees.some((t) => t.treeId === treeId);
  if (!has && party.trees.length >= PARTY_LIMITS.trees) return party;
  const next = has ? party.trees.map((t) => (t.treeId === treeId ? readTreeRules({ ...t, ...patch }) ?? t : t)) : [...party.trees, readTreeRules({ treeId, ...patch })].filter(Boolean);
  return { ...party, trees: next };
};
export const removeTree = (party, treeId) => ({ ...party, trees: party.trees.filter((t) => t.treeId !== treeId) });

/** May this character spend points in this party tree? (the GM always may) */
export const maySpend = (rules, actorId, isGM = false) => isGM || (rules.spend === "all") || (rules.spend === "chosen" && rules.spenders.includes(actorId));
/** Who gets a party tree's rewards: the whole party, the learner, or the chosen ones. → actor ids */
export function receiversOf(rules, members, learnerId) {
  if (rules.rewards === "learner") return [learnerId];
  if (rules.rewards === "chosen") return members.filter((id) => rules.receivers.includes(id));
  return [...members];
}
