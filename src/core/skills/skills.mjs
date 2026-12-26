import { isPlainObject } from "../deep.mjs";
import { isFormKind } from "../forms/forms.mjs";

/**
 * Skills (board 57 A, owner 2026-11-14). Pure.
 * Item kinds: "magic" is shown as **Skill** (the stored id stays "magic" so existing items keep working), "passive"
 * (always on, sits in a passive slot) and "branch" (holds moves: other skills).
 * Item rules (flags.buxaframework.item):
 *   learn: { uuid, consume } — using the item teaches that skill (asks first); consume: one is used up.
 *   moves: [uuid] — a branch's moves (world or compendium skills), in order.
 *   skillSlots: { skill, passive } — extra slots this item gives while carried.
 * On a learned skill (flags.buxaframework.skill): { schemaVersion, source: uuid it was learned from, branchOf: id of the
 *   actor's branch item when it is one of its moves }.
 * Actor loadout (flags.buxaframework.skills): { schemaVersion, equipped: [itemId], passive: [itemId], open: [branchId] }.
 */
export const SKILL_KINDS = Object.freeze(["magic", "passive", "branch", "form"]);
export const SKILL_LIMITS = Object.freeze({ moves: 20, slots: 20, uuid: 300 });
export const SKILL_VERSION = 1;
export const LOADOUT_VERSION = 1;

export const isSkillKind = (kind) => SKILL_KINDS.includes(kind);
const okUuid = (v) => typeof v === "string" && v.length > 0 && v.length <= SKILL_LIMITS.uuid;
const okSlots = (n) => Number.isInteger(n) && n >= 0 && n <= SKILL_LIMITS.slots;

/** Checks the skill parts of an item's rules. err(field, message). */
export function validateSkillRules(rules, err) {
  if (rules.learn !== undefined && rules.learn !== null) {
    const l = rules.learn;
    if (!isPlainObject(l)) err("learn", "a skill to teach, or none");
    else {
      if (!okUuid(l.uuid)) err("learn.uuid", "drop a skill");
      if (typeof l.consume !== "boolean") err("learn.consume", "used up or stays");
    }
  }
  if (rules.moves !== undefined) {
    if (!Array.isArray(rules.moves) || rules.moves.length > SKILL_LIMITS.moves) err("moves", `up to ${SKILL_LIMITS.moves} moves`);
    else if (rules.moves.some((m) => !okUuid(m))) err("moves", "each move is a dropped skill");
    else if (new Set(rules.moves).size !== rules.moves.length) err("moves", "a move is listed twice");
  }
  if (rules.skillSlots !== undefined && rules.skillSlots !== null) {
    const s = rules.skillSlots;
    if (!isPlainObject(s) || !okSlots(s.skill ?? 0) || !okSlots(s.passive ?? 0)) err("skillSlots", `0 to ${SKILL_LIMITS.slots} each`);
  }
}

/** A learned skill's own flag, cleaned. */
export function readSkillFlag(flag) {
  if (!isPlainObject(flag) || flag.schemaVersion !== SKILL_VERSION) return { source: null, branchOf: null };
  return { source: okUuid(flag.source) ? flag.source : null, branchOf: typeof flag.branchOf === "string" && flag.branchOf ? flag.branchOf : null };
}

/**
 * A skill that works without a slot: a form lends it while on, or the item that gives it says "ready at once". It goes
 * when the form ends or the item comes off. mod: the item's flags.buxaframework
 */
export const readyMade = (mod) => (typeof mod?.formGrant === "string" && mod.formGrant !== "") || mod?.granted?.ready === true;

/** What slottedSkillIds and the use gate need to know of an item. mod: its flags.buxaframework */
export const skillFacts = (id, mod) => ({ id, branchOf: readSkillFlag(mod?.skill).branchOf, ready: readyMade(mod) });

export function readLoadout(flag) {
  const ids = (v) => (Array.isArray(v) ? [...new Set(v.filter((x) => typeof x === "string" && x))] : []);
  if (!isPlainObject(flag) || flag.schemaVersion !== LOADOUT_VERSION) return { equipped: [], passive: [], open: [] };
  return { equipped: ids(flag.equipped), passive: ids(flag.passive), open: ids(flag.open) };
}

/** Extra slots from the items an actor carries. items: [{ rules }] → { skill, passive } */
export function slotBonus(items) {
  let skill = 0;
  let passive = 0;
  for (const it of items) {
    const s = it?.rules?.skillSlots;
    if (isPlainObject(s)) { skill += okSlots(s.skill) ? s.skill : 0; passive += okSlots(s.passive) ? s.passive : 0; }
  }
  return { skill, passive };
}

/** A slot count: the world's limit (null = unlimited) plus bonus slots from items. → number | null */
export const capacity = (limit, bonus) => (limit === null || limit === undefined ? null : limit + (bonus || 0));

/**
 * What the Skills panel shows. skills: [{ id, kind, branchOf }] (the actor's skill items) ·
 * loadout (readLoadout) · cap: { skill: number|null, passive: number|null }
 * → { equipped: [id], passive: [id], unequipped: [id], moves: { branchId: [id] }, cap, open: Set }
 * Moves of a branch the actor knows sit inside it, never on their own. Ids that no longer exist drop out.
 */
export function loadoutView(skills, loadout, cap) {
  const byId = new Map(skills.map((s) => [s.id, s]));
  const moves = {};
  for (const s of skills) if (s.branchOf && byId.get(s.branchOf)?.kind === "branch") (moves[s.branchOf] ??= []).push(s.id);
  const top = skills.filter((s) => !(s.branchOf && byId.get(s.branchOf)?.kind === "branch"));
  const isTop = (id) => top.some((s) => s.id === id);
  const equipped = loadout.equipped.filter((id) => isTop(id) && byId.get(id).kind !== "passive");
  const passive = loadout.passive.filter((id) => isTop(id) && byId.get(id).kind === "passive");
  const used = new Set([...equipped, ...passive]);
  const rest = top.filter((s) => !used.has(s.id));
  return { equipped, passive, ready: rest.filter((s) => s.ready).map((s) => s.id), unequipped: rest.filter((s) => !s.ready).map((s) => s.id), moves, cap, open: new Set(loadout.open.filter((id) => moves[id])) };
}

/**
 * Equip, unequip or move a skill. view: loadoutView · skill: { id, kind } · to: "equipped" | "passive" | "none" ·
 * at: index or null (end) → { ok, loadout: { equipped, passive, open } } | { ok: false, reason: "full" | "wrong-kind" }
 */
export function moveSkill(view, skill, to, at = null) {
  // A ready skill (lent by a form, or by an item) works as it is: it never takes a slot.
  if (skill.ready && to !== "none") return { ok: false, reason: "ready" };
  const equipped = view.equipped.filter((id) => id !== skill.id);
  const passive = view.passive.filter((id) => id !== skill.id);
  const open = [...view.open];
  if (to === "equipped") {
    if (skill.kind === "passive") return { ok: false, reason: "wrong-kind" };
    if (view.cap.skill !== null && !view.equipped.includes(skill.id) && equipped.length >= view.cap.skill) return { ok: false, reason: "full" };
    equipped.splice(at === null ? equipped.length : Math.max(0, Math.min(at, equipped.length)), 0, skill.id);
  } else if (to === "passive") {
    if (skill.kind !== "passive") return { ok: false, reason: "wrong-kind" };
    if (view.cap.passive !== null && !view.passive.includes(skill.id) && passive.length >= view.cap.passive) return { ok: false, reason: "full" };
    passive.splice(at === null ? passive.length : Math.max(0, Math.min(at, passive.length)), 0, skill.id);
  }
  return { ok: true, loadout: { schemaVersion: LOADOUT_VERSION, equipped, passive, open: to === "none" ? open.filter((id) => id !== skill.id) : open } };
}

/**
 * Fewer slots than before (the item that gave them is gone, the world limit went down): the last skills over the limit
 * are unequipped. view: loadoutView → { loadout, dropped: [id] }
 */
export function trimLoadout(view) {
  const cut = (ids, cap) => (cap === null || cap === undefined ? ids : ids.slice(0, cap));
  const equipped = cut(view.equipped, view.cap.skill);
  const passive = cut(view.passive, view.cap.passive);
  const dropped = [...view.equipped.slice(equipped.length), ...view.passive.slice(passive.length)];
  return { loadout: { schemaVersion: LOADOUT_VERSION, equipped, passive, open: [...view.open].filter((id) => !dropped.includes(id)) }, dropped };
}

/**
 * Rules that do not fit the item's kind are dropped when it is saved, so a kind switch leaves nothing that still acts:
 * skills do not teach, give slots or hold storage; only a branch keeps moves. → a new rules object
 */
export function stripForKind(rules) {
  const out = { ...rules };
  if (isSkillKind(out.kind)) { delete out.learn; delete out.skillSlots; delete out.storage; delete out.grants; }
  if (out.kind !== "branch") delete out.moves;
  // DNA (ADR 0017): never a bag or worn equipment; only a DNA keeps the fields it fits.
  if (out.kind === "dna") { delete out.storage; delete out.grants; delete out.equip; }
  else delete out.dna;
  return out;
}

/**
 * Can this item be used now (a hotbar shortcut stays when its skill is unequipped later)? Skills only while equipped,
 * moves only while their branch is equipped; passives and branches are never used; other items always.
 * A form is used to turn it on and off, slotted or not. A ready skill (readyMade) needs no slot.
 * skill: { id, kind, branchOf, ready } · loadout: readLoadout
 */
export function skillUsable({ id, kind, branchOf, ready = false }, loadout) {
  if (!isSkillKind(kind) || isFormKind(kind)) return true;
  if (kind !== "magic") return false;
  return ready || loadout.equipped.includes(id) || (Boolean(branchOf) && loadout.equipped.includes(branchOf));
}

/**
 * The use gate for skills, on every path (sheet, token menu, combat pane, hotbar…): a magic skill is used only while it
 * or its branch is equipped. Passives and branches pass on (the use says "not usable"); NPCs have no Skills panel,
 * so their skills are never blocked. skill: { id, kind, branchOf, ready, npc } · loadout: readLoadout
 * → { ok: false, reason: "skill-unequipped" } | null
 */
export function skillUseBlock({ id, kind, branchOf, ready = false, npc = false }, loadout) {
  if (npc || kind !== "magic") return null;
  return skillUsable({ id, kind, branchOf, ready }, loadout) ? null : { ok: false, reason: "skill-unequipped" };
}

/**
 * Skills that count as equipped (board 57 A): the equipped and passive slots and the moves of an equipped branch.
 * Their "while equipped" effects and increases are on. A ready skill (readyMade) counts too.
 * loadout: readLoadout · items: [{ id, branchOf, ready }] → Set of ids
 */
export function slottedSkillIds(loadout, items) {
  const ids = new Set([...loadout.equipped, ...loadout.passive]);
  for (const it of items) if (it.ready || (it.branchOf && loadout.equipped.includes(it.branchOf))) ids.add(it.id);
  return ids;
}

/** Open or close an equipped branch's moves. */
export function toggleBranch(view, branchId) {
  const open = new Set(view.open);
  if (open.has(branchId)) open.delete(branchId); else open.add(branchId);
  return { schemaVersion: LOADOUT_VERSION, equipped: view.equipped, passive: view.passive, open: [...open] };
}

/**
 * Can this actor learn the skill? known: [source uuid] of the skills it has. → null | "known" | "no-skill"
 * A skill learned once (its source) is not learned again.
 */
export function learnBlock(uuid, known) {
  if (!okUuid(uuid)) return "no-skill";
  return known.includes(uuid) ? "known" : null;
}
