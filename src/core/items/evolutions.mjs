/**
 * Evolution Quests (boards 70 A-D, owner 2026-11-22). Pure.
 * Item or skill → Evolutions → Quests → the Evolution's reward. An Evolution is the upgrade; its quests unlock it.
 *
 * Setup lives in the item's rules (rules.evolutions, GM only). Progress lives in its own versioned flag on the same
 * item (flags.buxaframework.evolution), so a player's counter never touches the setup and every owned copy has its own.
 *
 * evolution = { id, name, text, img, rarity, look, show, needs: { mode: "all" | "count", n }, inOrder, after, excludes,
 *               reward: layer, quests: [quest] }
 *   show: "all" | "noReward" (reward hidden) | "nameOnly" (name and story only) | "secret" (not shown until the GM
 *         reveals it or its "after" evolution is unlocked). Once unlocked, everything shows.
 *   needs: all non-optional quests, or any n of them. inOrder: a quest opens when the ones above it are approved.
 *   after: another evolution that must be unlocked first. excludes: evolutions it can't be had together with.
 * quest = { id, name, text, img, rarity, look, type: "check" | "counter", need, start, optional, read? }
 *   read (owner 2026-11-29): a checkbox quest that ticks itself when the player opens that journal (uuid).
 *   by: "read" | "quest" (board 101: done by reading `read`, or when the journal quest `quest` is marked done;
 *   missing = by hand, or by reading when `read` is set — quests saved before board 101).
 * look = { accent?: "#rrggbb", frame?: rarity, banner?: path }   (missing parts: the rarity's own look)
 * layer = the reward: { increases, dice, effects, attached, things, stacks, onUse, moves, look: { name, img, rarity } }
 *         (any part optional), the same entries the item itself can have, added on top once unlocked.
 *         Or { becomes: uuid } (board 94): the item or skill is swapped for that world item when it unlocks.
 *
 * progress = { schemaVersion: 1, rev, evolutions: { [id]: { state: "locked" | "asked" | "unlocked", revealed,
 *              quests: { [id]: { value, state: "open" | "asked" | "approved" } } } } }
 */
import { isPlainObject, deepClone } from "../deep.mjs";
import { RARITIES } from "../rarity.mjs";

/** Board 101: how a checkbox quest is done ("" = by hand). doneBy(q) also reads quests saved before. */
export const DONE_BY = Object.freeze(["", "read", "quest"]);
export const doneBy = (q) => (q?.type !== "check" ? "" : q.by ?? (q.read ? "read" : ""));
export const EVOLUTION_VERSION = 1;
export const EVO_LIMITS = Object.freeze({ evolutions: 12, quests: 12, name: 80, text: 4000, need: 9999, path: 400 });
export const SHOW = Object.freeze(["all", "noReward", "nameOnly", "secret"]);
export const QUEST_TYPES = Object.freeze(["check", "counter"]);
/** Reward parts: lists added after the item's own (ids prefixed so they never collide). */
export const LAYER_LISTS = Object.freeze(["increases", "dice", "effects", "attached", "things", "stacks", "onUse"]);
const HEX = /^#[0-9a-fA-F]{6}$/;
const isText = (v, max) => typeof v === "string" && v.length <= max;
const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;

export const newQuest = (id, type = "counter") => ({ id, name: "", text: "", img: "", rarity: "common", look: {}, type, need: type === "counter" ? 10 : 1, start: 0, optional: false });
export const newEvolution = (id) => ({ id, name: "", text: "", img: "", rarity: "rare", look: {}, show: "all", needs: { mode: "all", n: 1 }, inOrder: false, after: "", excludes: [], reward: {}, quests: [] });

function validateLook(look, f, err) {
  if (look === undefined) return;
  if (!isPlainObject(look)) return err(f, "an object");
  if (look.accent !== undefined && look.accent !== "" && !HEX.test(look.accent)) err(`${f}.accent`, "a colour like #c9a227");
  if (look.frame !== undefined && look.frame !== "" && !RARITIES.includes(look.frame)) err(`${f}.frame`, "a rarity");
  if (look.banner !== undefined && !isText(look.banner, EVO_LIMITS.path)) err(`${f}.banner`, "a picture path");
}

/**
 * Problems with rules.evolutions (missing = none). validateLayer(layer) → ["field: message"] checks a reward with the
 * item rules validator (passed in: rules.mjs imports this file).
 */
export function evolutionErrors(list, validateLayer) {
  const errors = [];
  const err = (f, m) => errors.push(`${f}: ${m}`);
  if (list === undefined) return errors;
  if (!Array.isArray(list)) return [`evolutions: a list`];
  if (list.length > EVO_LIMITS.evolutions) err("evolutions", `at most ${EVO_LIMITS.evolutions}`);
  const ids = new Set(list.map((e) => e?.id));
  list.forEach((e, i) => {
    const f = `evolutions.${i}`;
    if (!isPlainObject(e) || typeof e.id !== "string" || !e.id) return err(f, "an evolution");
    if (!isText(e.name, EVO_LIMITS.name) || !e.name.trim()) err(`${f}.name`, "a name");
    if (!isText(e.text ?? "", EVO_LIMITS.text)) err(`${f}.text`, `up to ${EVO_LIMITS.text} characters`);
    if (!isText(e.img ?? "", EVO_LIMITS.path)) err(`${f}.img`, "a picture path");
    if (!RARITIES.includes(e.rarity)) err(`${f}.rarity`, "a rarity");
    validateLook(e.look, `${f}.look`, err);
    if (!SHOW.includes(e.show)) err(`${f}.show`, SHOW.join(", "));
    if (!["all", "count"].includes(e.needs?.mode)) err(`${f}.needs`, "all or a number");
    else if (e.needs.mode === "count" && !isInt(e.needs.n, 1, EVO_LIMITS.quests)) err(`${f}.needs.n`, `1 to ${EVO_LIMITS.quests}`);
    if (typeof e.inOrder !== "boolean") err(`${f}.inOrder`, "on or off");
    if (e.after && (!ids.has(e.after) || e.after === e.id)) err(`${f}.after`, "another evolution of this item");
    if (!Array.isArray(e.excludes) || e.excludes.some((x) => !ids.has(x) || x === e.id)) err(`${f}.excludes`, "other evolutions of this item");
    if (!isPlainObject(e.reward)) err(`${f}.reward`, "a reward");
    else if (e.reward.becomes !== undefined && !(typeof e.reward.becomes === "string" && e.reward.becomes && e.reward.becomes.length <= EVO_LIMITS.path)) err(`${f}.reward.becomes`, "pick what it turns into");
    else {
      for (const m of validateLayer(e.reward)) errors.push(`${f}.reward.${m}`);
      const lk = e.reward.look;
      if (lk !== undefined) {
        if (!isPlainObject(lk)) err(`${f}.reward.look`, "an object");
        else {
          if (lk.name !== undefined && !isText(lk.name, EVO_LIMITS.name)) err(`${f}.reward.look.name`, "a name");
          if (lk.img !== undefined && !isText(lk.img, EVO_LIMITS.path)) err(`${f}.reward.look.img`, "a picture path");
          if (lk.rarity !== undefined && lk.rarity !== "" && !RARITIES.includes(lk.rarity)) err(`${f}.reward.look.rarity`, "a rarity");
        }
      }
    }
    if (!Array.isArray(e.quests) || e.quests.length > EVO_LIMITS.quests) return err(`${f}.quests`, `up to ${EVO_LIMITS.quests} quests`);
    const qids = new Set();
    e.quests.forEach((q, j) => {
      const qf = `${f}.quests.${j}`;
      if (!isPlainObject(q) || typeof q.id !== "string" || !q.id || qids.has(q.id)) return err(qf, "a quest");
      qids.add(q.id);
      if (!isText(q.name, EVO_LIMITS.name) || !q.name.trim()) err(`${qf}.name`, "a name");
      if (!isText(q.text ?? "", EVO_LIMITS.text)) err(`${qf}.text`, `up to ${EVO_LIMITS.text} characters`);
      if (!isText(q.img ?? "", EVO_LIMITS.path)) err(`${qf}.img`, "a picture path");
      if (!RARITIES.includes(q.rarity)) err(`${qf}.rarity`, "a rarity");
      validateLook(q.look, `${qf}.look`, err);
      if (!QUEST_TYPES.includes(q.type)) err(`${qf}.type`, "checkbox or counter");
      if (q.type === "counter") {
        if (!isInt(q.need, 1, EVO_LIMITS.need)) err(`${qf}.need`, `1 to ${EVO_LIMITS.need}`);
        if (!isInt(q.start ?? 0, 0, EVO_LIMITS.need) || (q.start ?? 0) > q.need) err(`${qf}.start`, "0 up to the goal");
      }
      if (typeof q.optional !== "boolean") err(`${qf}.optional`, "on or off");
      if (q.read !== undefined && !(typeof q.read === "string" && q.read.length <= 300)) err(`${qf}.read`, "pick a journal");
      if (q.quest !== undefined && !(typeof q.quest === "string" && q.quest.length <= 300)) err(`${qf}.quest`, "pick a quest");
      if (q.by !== undefined && !DONE_BY.includes(q.by)) err(`${qf}.by`, "by hand, reading or a quest");
    });
    if (e.needs?.mode === "count" && e.needs.n > e.quests.filter((q) => !q.optional).length) err(`${f}.needs.n`, "not more than the quests that count");
  });
  return errors;
}

/** The progress flag, read safely: unknown or damaged data reads as "nothing done yet" (ADR 0001). */
export function readProgress(flag) {
  const out = { schemaVersion: EVOLUTION_VERSION, rev: 0, evolutions: {} };
  if (!isPlainObject(flag) || flag.schemaVersion !== EVOLUTION_VERSION) return out;
  out.rev = Number.isInteger(flag.rev) && flag.rev >= 0 ? flag.rev : 0;
  for (const [id, e] of Object.entries(isPlainObject(flag.evolutions) ? flag.evolutions : {})) {
    if (!isPlainObject(e)) continue;
    const quests = {};
    for (const [qid, q] of Object.entries(isPlainObject(e.quests) ? e.quests : {})) {
      if (!isPlainObject(q)) continue;
      quests[qid] = { value: isInt(q.value, 0, EVO_LIMITS.need) ? q.value : 0, state: ["open", "asked", "approved"].includes(q.state) ? q.state : "open" };
    }
    out.evolutions[id] = { state: ["locked", "asked", "unlocked"].includes(e.state) ? e.state : "locked", revealed: e.revealed === true, quests };
  }
  return out;
}

const evoProg = (progress, id) => progress?.evolutions?.[id] ?? { state: "locked", revealed: false, quests: {} };
/** A quest's own progress; the value is clamped to today's goal (the GM may have lowered it). */
export function questProgress(quest, progress, evoId) {
  const p = evoProg(progress, evoId).quests[quest.id];
  const max = quest.type === "counter" ? quest.need : 1;
  const value = Math.min(max, p ? p.value : Math.min(max, quest.start ?? 0));
  return { value, max, done: value >= max, state: p?.state ?? "open" };
}

/** Whether a quest can be worked on now ("In order": every counting quest above it is approved). */
export function questOpen(evo, index, progress) {
  if (!evo.inOrder) return true;
  return evo.quests.slice(0, index).every((q) => q.optional || questProgress(q, progress, evo.id).state === "approved");
}

/**
 * Where an evolution stands. → { approved, needed, ready, state, blocked: "" | "after" | "excludes" }
 * ready: enough quests approved to ask the GM for the unlock. blocked: its "after" is not unlocked yet, or one it
 * can't be had with is unlocked.
 */
export function evolutionStatus(evo, all, progress) {
  const counting = evo.quests.filter((q) => !q.optional);
  const approved = counting.filter((q) => questProgress(q, progress, evo.id).state === "approved").length;
  const needed = evo.needs?.mode === "count" ? Math.min(evo.needs.n, counting.length) : counting.length;
  const state = evoProg(progress, evo.id).state;
  const unlocked = (id) => evoProg(progress, id).state === "unlocked";
  let blocked = "";
  if (evo.after && !unlocked(evo.after)) blocked = "after";
  else if ((evo.excludes ?? []).some(unlocked) || all.some((o) => o.id !== evo.id && (o.excludes ?? []).includes(evo.id) && unlocked(o.id))) blocked = "excludes";
  return { approved, needed, ready: approved >= needed && state !== "unlocked" && !blocked, state, blocked };
}

/**
 * What one viewer may see of an evolution. The GM sees everything. → null (not shown) |
 * { quests: bool, reward: bool } (name and story always, when shown)
 */
export function visibleParts(evo, all, progress, isGM) {
  if (isGM) return { quests: true, reward: true };
  const p = evoProg(progress, evo.id);
  if (p.state === "unlocked") return { quests: true, reward: true };
  if (evo.show === "secret" && !p.revealed && !(evo.after && evoProg(progress, evo.after).state === "unlocked")) return null;
  if (evo.show === "nameOnly") return { quests: false, reward: false };
  return { quests: true, reward: evo.show === "all" };
}

const prefixed = (evoId, entry) => (isPlainObject(entry) && typeof entry.id === "string" ? { ...entry, id: `evo-${evoId}-${entry.id}` } : entry);

/**
 * The item as it plays: its own rules plus the rewards of every unlocked evolution, in the evolutions' order
 * (never written back; locking one again takes its reward away). rules: validated item rules or null.
 */
export function applyEvolutions(rules, progress) {
  if (!rules || !Array.isArray(rules.evolutions) || !rules.evolutions.length) return rules;
  const open = rules.evolutions.filter((e) => evoProg(progress, e.id).state === "unlocked");
  if (!open.length) return rules;
  const out = deepClone(rules);
  for (const e of open) {
    const r = e.reward ?? {};
    for (const key of LAYER_LISTS) {
      if (!Array.isArray(r[key]) || !r[key].length) continue;
      out[key] = [...(Array.isArray(out[key]) ? out[key] : []), ...r[key].map((x) => prefixed(e.id, x))];
    }
    if (Array.isArray(r.moves) && r.moves.length) out.moves = [...new Set([...(out.moves ?? []), ...r.moves])];
    if (r.look?.rarity) out.rarity = r.look.rarity;
  }
  return out;
}

/** The reward's new name and picture, if an unlocked evolution changes them (the last one wins). */
export function evolvedLook(rules, progress) {
  const look = {};
  for (const e of rules?.evolutions ?? []) {
    if (evoProg(progress, e.id).state !== "unlocked") continue;
    if (e.reward?.look?.name) look.name = e.reward.look.name;
    if (e.reward?.look?.img) look.img = e.reward.look.img;
  }
  return look;
}

/** Which evolution an entry of the played rules came from (its id is prefixed), or null. */
export function evolutionOfEntry(rules, entryId) {
  const m = /^evo-(.+?)-/.exec(String(entryId ?? ""));
  if (!m) return null;
  return (rules?.evolutions ?? []).find((e) => entryId.startsWith(`evo-${e.id}-`)) ?? null;
}

// ---- Changes (pure: progress in, progress out). Each returns { ok, progress } or { ok: false, reason }. ----

function withEvo(progress, evoId, fn) {
  const next = deepClone(progress);
  next.evolutions[evoId] ??= { state: "locked", revealed: false, quests: {} };
  fn(next.evolutions[evoId]);
  next.rev = (progress.rev ?? 0) + 1;
  return next;
}
const find = (rules, evoId, questId) => {
  const evo = (rules?.evolutions ?? []).find((e) => e.id === evoId);
  const index = evo ? evo.quests.findIndex((q) => q.id === questId) : -1;
  return { evo, quest: index >= 0 ? evo.quests[index] : null, index };
};

/** The player (or GM) moves a counter or ticks a checkbox. Only an open quest that is not waiting or approved. */
export function setQuestValue(rules, progress, evoId, questId, value, { gm = false } = {}) {
  const { evo, quest, index } = find(rules, evoId, questId);
  if (!quest) return { ok: false, reason: "missing" };
  const qp = questProgress(quest, progress, evoId);
  if (!gm && (qp.state !== "open" || !questOpen(evo, index, progress))) return { ok: false, reason: "closed" };
  if (evoProg(progress, evoId).state === "unlocked" && !gm) return { ok: false, reason: "closed" };
  const v = Math.max(0, Math.min(qp.max, Math.trunc(Number(value) || 0)));
  return { ok: true, progress: withEvo(progress, evoId, (e) => { e.quests[questId] = { value: v, state: qp.state }; }) };
}

/** Finish: the goal is reached; the quest waits for the GM. */
export function askQuest(rules, progress, evoId, questId) {
  const { evo, quest, index } = find(rules, evoId, questId);
  if (!quest) return { ok: false, reason: "missing" };
  const qp = questProgress(quest, progress, evoId);
  if (qp.state !== "open" || !qp.done || !questOpen(evo, index, progress)) return { ok: false, reason: "not-done" };
  return { ok: true, progress: withEvo(progress, evoId, (e) => { e.quests[questId] = { value: qp.value, state: "asked" }; }) };
}

/** GM: approve (or set approved directly), reject (keeps the progress), reset (back to its start). */
export function judgeQuest(rules, progress, evoId, questId, verdict) {
  const { quest } = find(rules, evoId, questId);
  if (!quest) return { ok: false, reason: "missing" };
  const qp = questProgress(quest, progress, evoId);
  if (verdict === "approve") return { ok: true, progress: withEvo(progress, evoId, (e) => { e.quests[questId] = { value: qp.max, state: "approved" }; }) };
  if (verdict === "reject") return { ok: true, progress: withEvo(progress, evoId, (e) => { e.quests[questId] = { value: qp.value, state: "open" }; }) };
  if (verdict === "reset") return { ok: true, progress: withEvo(progress, evoId, (e) => { delete e.quests[questId]; }) };
  return { ok: false, reason: "verdict" };
}

/**
 * The evolution's own state. "ask" (it is ready; the GM is asked), "unlock" (GM: needs ready unless force),
 * "decline" (GM said not yet: back to locked, approvals kept), "lock" (GM takes it back), "reveal" / "hide" (secret).
 */
export function setEvolution(rules, progress, evoId, action, { force = false } = {}) {
  const evo = (rules?.evolutions ?? []).find((e) => e.id === evoId);
  if (!evo) return { ok: false, reason: "missing" };
  const st = evolutionStatus(evo, rules.evolutions, progress);
  const put = (fn) => ({ ok: true, progress: withEvo(progress, evoId, fn) });
  if (action === "ask") return st.ready && st.state === "locked" ? put((e) => { e.state = "asked"; }) : { ok: false, reason: "not-ready" };
  if (action === "unlock") {
    if (st.state === "unlocked") return { ok: false, reason: "already" };
    if (!force && !st.ready) return { ok: false, reason: st.blocked || "not-ready" };
    return put((e) => { e.state = "unlocked"; });
  }
  if (action === "decline") return st.state === "asked" ? put((e) => { e.state = "locked"; }) : { ok: false, reason: "not-asked" };
  if (action === "lock") return st.state === "unlocked" ? put((e) => { e.state = "locked"; }) : { ok: false, reason: "not-unlocked" };
  if (action === "reveal" || action === "hide") return put((e) => { e.revealed = action === "reveal"; });
  return { ok: false, reason: "action" };
}
