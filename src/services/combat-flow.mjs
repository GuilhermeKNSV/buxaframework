import { resolveDice } from "../core/items/dice.mjs";
import { flatText, rollText, costParts, priceCosts, unmetNeed } from "../core/items/roll-plan.mjs";
import { boostFormula } from "../core/categories/categories.mjs";
import { attacksOf } from "../core/attacks/attacks.mjs";
import { costsDue, critRow, combineRollMode, stealFrom, needsCounter } from "../core/attacks/engine.mjs";
import { newSession, readSession, addTargets, setCounter, settleTie, rerollTie, decideAlone, firedResults, dueMoment, scaleFor,
  appliedKey, isApplied, markApplied, unmarkApplied, addRolls, markPaid, targetOf, stageOf, dropTarget } from "../core/attacks/session.mjs";

/**
 * Runs one use of an attack (combat dice rework, docs/spec/combat-dice.md). The chat message holds the session; the
 * attacker writes their own message, and the GM writes everything a player may not (counter-rolls, costs after the
 * test, applying to other creatures) through the authority channel.
 * deps: { roll(formula, { maximize }), statsOf(actor), catBoost(item, rules)?, resources: { get, change },
 *   giveEffect(actor, uuid, { count, source }), takeStacks(actor, uuid, n), categoriesOf(actor)?, userById(id),
 *   catModes(item)? → { against: [catId], catName(id), sources: [{ mode, why }] } (roll modes against the targets' categories),
 *   applyDamage(actor, amount, message) → { delta, lost?: { value, temp } } (HP actually lost; negative when healed; dnd5e: > 0 damage),
 *   hp?: { get(actor) → { value, temp, max }, set(actor, { value, temp }) } (exact Undo of damage and healing),
 *   defaults(), rulesOf(item), fromUuid(uuid), messages: { create(session, actor), get(id), update(message, session) },
 *   authority, user(), logger }
 */
export const COMBAT_OPS = Object.freeze({ counter: "combat.counter", apply: "combat.apply", decide: "combat.decide", undo: "combat.undo", next: "combat.next" });
const RESULT_CRIT = new Set(["hit", "range"]);

export function createCombatFlow(deps) {
  const { roll, statsOf, resources, defaults, rulesOf, fromUuid, messages, authority, user, logger } = deps;
  const facesOf = (r) => (r?.dice?.[0]?.results ?? []).filter((x) => x.active !== false && !x.discarded).map((x) => x.result);
  const attackOf = (rules, id) => attacksOf(rules).find((a) => a.id === id) ?? null;
  // GM writes to one message go one at a time, so two answers arriving together never overwrite each other.
  const chains = new Map();
  const serial = (id, fn) => {
    const run = (chains.get(id) ?? Promise.resolve()).then(fn, fn);
    chains.set(id, run);
    const done = () => { if (chains.get(id) === run) chains.delete(id); };
    run.then(done, done);
    return run;
  };
  // Every GM-side write runs on the active GM only (its serial queue), so two GMs pressing at once never both pay or apply.
  const viaGM = async (op, payload, handler) => {
    if (user()?.isActiveGM === true) return handler({ payload, senderId: user().id });
    const res = await authority.request(op, payload);
    return res.ok ? res.result : { ok: false, reason: res.error };
  };
  const asParts = (costs) => costParts({}, costs.map((cost) => ({ cost: { ...cost, mode: "add" } })));

  /** The roll text of a test or counter part. → { formula } | { error } */
  function partFormula(part, stats, mode, extra = 0, boost = null) {
    const entry = { mode: "fixed", kind: "dice", count: part.count, faces: part.faces, modifier: part.modifier, also: part.also, bonus: part.bonus ?? 0, rollMode: "normal" };
    const r = resolveDice(entry, stats);
    if (!r.known) return { error: "dice-unresolved" };
    const dice = mode === "advantage" ? `${part.count * 2}d${part.faces}kh${part.count}` : mode === "disadvantage" ? `${part.count * 2}d${part.faces}kl${part.count}` : `${part.count}d${part.faces}`;
    const label = part.label ? `[${part.label.replace(/[[\]{}()]/g, "")}]` : "";
    const plus = extra ? (extra > 0 ? `+${extra}` : `${extra}`) : "";
    const text = `${dice}${label}${flatText(r)}${plus}`;
    return { formula: boost ? boostFormula(text, boost) : text };
  }
  async function rollPart(formula) {
    const r = await roll(formula);
    return { formula, faces: facesOf(r), total: r.total };
  }

  /** Pays costs from an actor; refunds what was paid if one fails. → { ok, paid } */
  async function pay(actor, costs) {
    if (!costs.length || !actor || !resources) return { ok: true, paid: [] };
    const parts = asParts(costs);
    const short = unmetNeed(parts, (id) => resources.get(actor, id));
    if (short) return { ok: false, reason: "cannot-afford", cost: short };
    const priced = await priceCosts(parts, { have: (id) => resources.get(actor, id), rollTotal: async (f) => (await roll(f))?.total ?? 0 });
    for (const c of priced) if ((resources.get(actor, c.resource)?.value ?? 0) < c.amount) return { ok: false, reason: "cannot-afford", cost: c };
    const paid = [];
    for (const c of priced) {
      const res = await resources.change(actor, c.resource, -c.amount);
      if (res?.ok === false) { for (const p of paid) await resources.change(actor, p.resource, p.amount); return { ok: false, reason: "cannot-afford", cost: c }; }
      paid.push(c);
    }
    return { ok: true, paid };
  }

  /**
   * Start an attack: pay its "on use" costs, roll the test, post the card. A CD test or no test is decided now.
   * o: { rollMode: "normal" | "advantage" | "disadvantage", bonus: number, skipTest: bool ("Roll dice only": no test, Hit results fire) }
   */
  async function start(item, attackId, o = {}) {
    const rules = rulesOf(item);
    const attack = attackOf(rules, attackId);
    if (!attack) return { ok: false, reason: "no-attack" };
    const actor = item.actor;
    if (!actor || actor.isOwner !== true) return { ok: false, reason: "not-allowed" };
    const world = defaults();
    let session = newSession({ item: item.uuid, attack: attack.id, name: attack.name, actor: actor.uuid, user: user().id });
    let testRoll = null;
    if (o.skipTest === true) session.skipTest = true;
    if (attack.test && o.skipTest !== true) {
      const cm = deps.catModes ? deps.catModes(item) : null;
      const vs = (attack.test.vsCats ?? []).filter((x) => (cm?.against ?? []).includes(x.cat)).map((x) => ({ mode: x.mode, why: `${attack.name} · vs ${cm.catName?.(x.cat) ?? x.cat}` }));
      const mode = combineRollMode([{ mode: o.rollMode ?? "normal", why: "" }, { mode: attack.test.rollMode, why: attack.name }, ...(cm?.sources ?? []), ...vs]);
      const boost = deps.catBoost ? deps.catBoost(item, rules)?.forPurpose("check") : null;
      const f = partFormula(attack.test, statsOf(actor), mode.mode, Number.isInteger(o.bonus) ? o.bonus : 0, boost);
      if (f.error) return { ok: false, reason: f.error };
      testRoll = { formula: f.formula, mode: mode.mode, why: mode.why };
    }
    const use = await pay(actor, costsDue(attack, "use"));
    if (!use.ok) return use;
    try {
      if (testRoll) {
        const r = await rollPart(testRoll.formula);
        session.test = { ...testRoll, faces: r.faces, total: r.total, natural: r.faces.reduce((a, b) => a + b, 0) };
      }
    } catch (error) {
      logger?.error("combat test roll failed", error);
      for (const p of use.paid) await resources.change(actor, p.resource, p.amount);
      return { ok: false, reason: "roll-failed" };
    }
    session = markPaid(session, "use");
    const paid = [...use.paid];
    let message = null;
    try {
      if (!needsCounter(attack) || o.skipTest === true) {
        session = decideAlone(session, attack, world);
        const moment = dueMoment(session);
        if (moment) { const r = await pay(actor, costsDue(attack, moment)); if (r.ok) { paid.push(...r.paid); session = markPaid(session, moment); } }
      }
      message = await messages.create(session, actor);
    } catch (error) { logger?.error("combat card could not be posted", error); }
    // No card, no use: give back everything that was paid.
    if (!message) { for (const p of paid) await resources.change(actor, p.resource, p.amount); return { ok: false, reason: "failed" }; }
    return { ok: true, message, session };
  }

  async function load(messageId) {
    const message = messages.get(messageId);
    const s = readSession(message?.flags?.buxaframework);
    if (!s) return { error: "no-session" };
    const item = await fromUuid(s.item);
    const attack = item ? attackOf(rulesOf(item), s.attack) : null;
    if (!attack) return { error: "no-attack" };
    return { message, s, item, attack };
  }
  const isAuthor = (s, u) => u?.isGM === true || s.user === u?.id;

  /** Drag the test die onto creatures: they become the targets (several only if the test allows it). */
  async function challenge(messageId, targets) {
    const L = await load(messageId);
    if (L.error) return { ok: false, reason: L.error };
    if (!isAuthor(L.s, user())) return { ok: false, reason: "not-allowed" };
    if (!needsCounter(L.attack) || L.s.skipTest === true) return { ok: false, reason: "no-counter" };
    // Once the use is settled (a win/loss cost paid, or past the counter stage), new targets would charge both costs.
    const stage = stageOf(L.s, L.attack);
    if ((stage !== "target" && stage !== "counter") || Object.entries(L.s.paid ?? {}).some(([k, v]) => v && k !== "use")) return { ok: false, reason: "no-counter" };
    const { session, added } = addTargets(L.s, targets.filter((t) => t.actor !== L.s.actor), { multi: L.attack.test.multi === true });
    if (!added.length) return { ok: false, reason: "no-target" };
    await messages.update(L.message, session);
    return { ok: true, added };
  }

  /** The defender rolls their counter-test (their owner, or the GM for them); the GM records it. */
  async function counter(messageId, actorUuid) {
    const L = await load(messageId);
    if (L.error) return { ok: false, reason: L.error };
    const t = targetOf(L.s, actorUuid);
    if (!t || t.counter) return { ok: false, reason: "not-waiting" };
    const defender = await fromUuid(actorUuid);
    // A deleted token or actor can never defend: the author (or GM) drops it so the attack goes on.
    if (!defender && isAuthor(L.s, user())) return viaGM(COMBAT_OPS.counter, { message: messageId, actor: actorUuid, gone: true }, onCounter);
    if (!defender || (defender.isOwner !== true && user()?.isGM !== true)) return { ok: false, reason: "not-allowed" };
    const f = partFormula(L.attack.test.counter, statsOf(defender), "normal");
    if (f.error) return { ok: false, reason: f.error };
    let r;
    try { r = await rollPart(f.formula); } catch (error) { logger?.error("counter roll failed", error); return { ok: false, reason: "roll-failed" }; }
    const payload = { message: messageId, actor: actorUuid, roll: r };
    return viaGM(COMBAT_OPS.counter, payload, onCounter);
  }

  /** GM: record a counter-roll, roll a tie again when the rule says so, then pay the costs that are now due. */
  const onCounter = (a) => serial(a?.payload?.message, () => onCounterNow(a));
  async function onCounterNow({ payload, senderId }) {
    const L = await load(payload?.message);
    if (L.error) return { ok: false, reason: L.error };
    const defender = await fromUuid(payload.actor);
    const sender = deps.userById ? deps.userById(senderId) : null;
    if (!defender && payload.gone === true && isAuthor(L.s, sender)) {
      const t = targetOf(L.s, payload.actor);
      if (!t || t.counter) return { ok: false, reason: "not-waiting" };
      const s = await payDue(dropTarget(L.s, payload.actor), L.attack);
      await messages.update(L.message, s);
      return { ok: true, dropped: payload.actor };
    }
    if (!defender || !(sender?.isGM || defender.testUserPermission?.(sender, "OWNER"))) return { ok: false, reason: "not-allowed" };
    const r = payload.roll;
    if (!r || !Number.isFinite(r.total) || !Array.isArray(r.faces)) return { ok: false, reason: "bad-roll" };
    const world = defaults();
    let s = setCounter(L.s, payload.actor, r, L.attack, world);
    // "Reroll" ties: the GM's client rolls both again (a few times at most).
    const again = partFormula(L.attack.test.counter, statsOf(defender), "normal");
    for (let i = 0; i < 5 && !again.error && targetOf(s, payload.actor)?.decided?.outcome === "reroll"; i++) {
      const a = await rollPart(L.s.test.formula);
      const c = await rollPart(again.formula);
      s = rerollTie(s, payload.actor, { faces: a.faces, total: a.total, natural: a.faces.reduce((x, y) => x + y, 0) }, c, L.attack, world);
    }
    s = await payDue(s, L.attack);
    await messages.update(L.message, s);
    return { ok: true, decided: targetOf(s, payload.actor)?.decided ?? null };
  }

  async function payDue(s, attack) {
    const moment = dueMoment(s);
    if (!moment || s.paid[moment]) return s;
    const attacker = await fromUuid(s.actor);
    const r = await pay(attacker, costsDue(attack, moment));
    if (!r.ok) logger?.warn(`combat: ${moment} cost could not be paid`, r);
    return markPaid(s, moment);
  }

  /** GM: settle a "GM decides" tie. */
  async function decide(messageId, actorUuid, outcome) {
    if (user()?.isGM !== true) return { ok: false, reason: "not-allowed" };
    return viaGM(COMBAT_OPS.decide, { message: messageId, actor: actorUuid, outcome }, onDecide);
  }
  const senderIsGM = (senderId) => (deps.userById ? deps.userById(senderId) : null)?.isGM === true;
  const onDecide = ({ payload, senderId }) => (senderIsGM(senderId)
    ? serial(payload?.message, () => decideNow(payload.message, payload.actor, payload.outcome)) : { ok: false, reason: "not-allowed" });
  async function decideNow(messageId, actorUuid, outcome) {
    const L = await load(messageId);
    if (L.error) return { ok: false, reason: L.error };
    const s = await payDue(settleTie(L.s, actorUuid, outcome, L.attack, defaults()), L.attack);
    await messages.update(L.message, s);
    return { ok: true };
  }

  /** Roll the dice of every result that happened (once for all targets; a crit changes Hit and range damage). */
  async function next(messageId) {
    const L = await load(messageId);
    if (L.error) return { ok: false, reason: L.error };
    if (!isAuthor(L.s, user())) return { ok: false, reason: "not-allowed" };
    if (stageOf(L.s, L.attack) !== "results") return { ok: false, reason: "nothing-to-roll" };
    const actor = await fromUuid(L.s.actor);
    const stats = actor ? statsOf(actor) : null;
    const rules = rulesOf(L.item);
    const boost = deps.catBoost && actor ? deps.catBoost(L.item, rules) : null;
    const fired = firedResults(L.s);
    const done = new Set(L.s.rolls.map((r) => r.result));
    const rolls = [];
    for (const result of L.attack.results) {
      if (!fired.has(result.id) || done.has(result.id)) continue;
      for (const raw of result.dice ?? []) {
        const entry = RESULT_CRIT.has(result.on) && ["damage", "healing", undefined].includes(raw.purpose) ? critRow(raw, L.s.crit) : raw;
        const r = resolveDice(entry, stats);
        const text = rollText(entry, r);
        if (!text) return { ok: false, reason: "dice-unresolved" };
        const formula = boost ? boostFormula(text, boost.forPurpose(entry.purpose ?? "damage")) : text;
        let out;
        try { out = await roll(formula, { maximize: entry.maximize === true }); } catch (error) { logger?.error("combat result roll failed", error); return { ok: false, reason: "roll-failed" }; }
        const max = r.roll ? null : r.count * r.faces + (r.flat ?? 0);
        const min = r.roll ? null : r.count + (r.flat ?? 0);
        rolls.push({ id: `${result.id}.${raw.id}`, result: result.id, entry: raw.id, label: raw.name || raw.label || result.name || "", purpose: raw.purpose ?? "damage", formula, total: out.total, max, min });
      }
    }
    return viaGM(COMBAT_OPS.next, { message: messageId, rolls }, onNext);
  }

  /** GM: record the result dice one press at a time; a second press (author and GM together) is refused, not merged. */
  const onNext = (a) => serial(a?.payload?.message, () => onNextNow(a));
  async function onNextNow({ payload, senderId }) {
    const L = await load(payload?.message);
    if (L.error) return { ok: false, reason: L.error };
    if (!isAuthor(L.s, deps.userById ? deps.userById(senderId) : null)) return { ok: false, reason: "not-allowed" };
    const rolls = Array.isArray(payload.rolls) ? payload.rolls : [];
    if (rolls.some((r) => !Number.isFinite(r?.total) || typeof r?.result !== "string")) return { ok: false, reason: "bad-roll" };
    const fired = firedResults(L.s);
    const done = new Set(L.s.rolls.map((r) => r.result));
    if (stageOf(L.s, L.attack) !== "results" || !rolls.length || rolls.some((r) => !fired.has(r.result) || done.has(r.result))) return { ok: false, reason: "nothing-to-roll" };
    await messages.update(L.message, addRolls(L.s, rolls));
    return { ok: true, rolls };
  }

  /**
   * Apply part of a use to a creature: a rolled die ("rollId"), or a result's effects, stacks and steal ("fx:resultId").
   * Goes through the GM; each part reaches each creature once.
   */
  async function apply(messageId, part, actorUuid) {
    const payload = { message: messageId, part, actor: actorUuid };
    return viaGM(COMBAT_OPS.apply, payload, onApply);
  }

  const onApply = (a) => serial(a?.payload?.message, () => onApplyNow(a));
  async function onApplyNow({ payload, senderId }) {
    const L = await load(payload?.message);
    if (L.error) return { ok: false, reason: L.error };
    const sender = deps.userById ? deps.userById(senderId) : null;
    if (!isAuthor(L.s, sender)) return { ok: false, reason: "not-allowed" };
    if (isApplied(L.s, payload.part, payload.actor)) return { ok: false, reason: "already-applied" };
    const target = await fromUuid(payload.actor);
    if (!target || target.documentName !== "Actor") return { ok: false, reason: "no-target" };
    const part = String(payload.part ?? "");
    let record;
    if (part.startsWith("fx:")) {
      const result = L.attack.results.find((r) => r.id === part.slice(3));
      const scale = result ? scaleFor(L.s, result.id, payload.actor) : 0;
      if (!result || scale === 0) return { ok: false, reason: "not-for-target" };
      record = await applyExtras(L, result, target, scale);
    } else {
      const r = L.s.rolls.find((x) => x.id === part);
      if (!r) return { ok: false, reason: "no-roll" };
      if (r.purpose !== "damage" && r.purpose !== "healing") return { ok: false, reason: "not-for-target" };
      const scale = scaleFor(L.s, r.result, payload.actor);
      if (scale === 0) return { ok: false, reason: "not-for-target" };
      const amount = Math.floor(r.total * scale);
      const heal = r.purpose === "healing";
      const res = await deps.applyDamage(target, heal ? -amount : amount, L.message);
      record = { kind: heal ? "heal" : "damage", amount, delta: res?.delta ?? null, ...(res?.lost ? { lost: res.lost } : {}) };
    }
    await messages.update(L.message, markApplied(L.s, part, payload.actor, record));
    return { ok: true, record };
  }

  async function applyExtras(L, result, target, scale = 1) {
    const source = { item: L.item.uuid, name: L.item.name };
    const attacker = await fromUuid(L.s.actor);
    const out = { kind: "extras", effects: [], stacks: [], steal: null };
    for (const a of result.attached ?? []) {
      const who = a.target === "self" ? attacker : target;
      if (who) out.effects.push({ actor: who.uuid, res: await deps.giveEffect(who, a.uuid, { source }) });
    }
    for (const st of result.stacks ?? []) {
      const who = st.who === "self" ? attacker : target;
      if (!who) continue;
      out.stacks.push({ actor: who.uuid, uuid: st.uuid, n: st.n, res: st.n > 0 ? await deps.giveEffect(who, st.uuid, { count: st.n, source }) : await deps.takeStacks(who, st.uuid, -st.n) });
    }
    if (result.steal && attacker && resources) {
      const dealt = L.s.rolls.filter((r) => r.result === result.id && r.purpose === "damage").reduce((a, r) => a + r.total, 0) * scale;
      const { resource, amount } = stealFrom(result.steal, deps.categoriesOf?.(target) ?? [], dealt);
      const have = resources.get(target, resource)?.value ?? 0;
      const took = Math.min(have, amount);
      if (took > 0) { await resources.change(target, resource, -took); await resources.change(attacker, resource, took); }
      out.steal = { resource, amount: took };
    }
    return out;
  }

  /** GM: undo one applied part (damage healed back, healing taken back, a steal returned). */
  async function undo(messageId, key) {
    if (user()?.isGM !== true) return { ok: false, reason: "not-allowed" };
    return viaGM(COMBAT_OPS.undo, { message: messageId, key }, onUndo);
  }
  const onUndo = ({ payload, senderId }) => (senderIsGM(senderId)
    ? serial(payload?.message, () => undoNow(payload.message, String(payload.key ?? ""))) : { ok: false, reason: "not-allowed" });
  async function undoNow(messageId, key) {
    const L = await load(messageId);
    if (L.error) return { ok: false, reason: L.error };
    const rec = L.s.applied?.[key];
    if (!rec) return { ok: false, reason: "not-applied" };
    // Effects and stacks can't be taken back here; un-marking them would let a second apply double them.
    if (rec.kind === "extras" && ((rec.effects ?? []).length || (rec.stacks ?? []).length)) return { ok: false, reason: "not-applied" };
    const actorUuid = key.slice(key.indexOf("|") + 1);
    const target = await fromUuid(actorUuid);
    // A deleted creature can't get anything back: refuse rather than report an undo that did nothing.
    if (!target) return { ok: false, reason: "no-target" };
    if ((rec.kind === "damage" || rec.kind === "heal") && rec.lost && deps.hp) {
      // Exact: what HP and temp HP each lost (or gained) goes back, keeping any change made since.
      const now = deps.hp.get(target);
      const value = Math.max(0, Math.min(now.max || Infinity, now.value + (Number(rec.lost.value) || 0)));
      await deps.hp.set(target, { value, temp: Math.max(0, now.temp + (Number(rec.lost.temp) || 0)) });
    } else if (rec.kind === "damage" || rec.kind === "heal") {
      const back = Number.isFinite(rec.delta) ? -rec.delta : rec.kind === "damage" ? -rec.amount : rec.amount;
      if (back) await deps.applyDamage(target, back, null);
    }
    if (rec.kind === "extras" && rec.steal?.amount && resources) {
      const attacker = await fromUuid(L.s.actor);
      await resources.change(target, rec.steal.resource, rec.steal.amount);
      if (attacker) await resources.change(attacker, rec.steal.resource, -rec.steal.amount);
    }
    await messages.update(L.message, unmarkApplied(L.s, key));
    return { ok: true };
  }

  function register() {
    authority.register(COMBAT_OPS.counter, onCounter);
    authority.register(COMBAT_OPS.apply, onApply);
    authority.register(COMBAT_OPS.decide, onDecide);
    authority.register(COMBAT_OPS.undo, onUndo);
    authority.register(COMBAT_OPS.next, onNext);
  }

  return { start, challenge, counter, decide, next, apply, undo, register, load, appliedKey };
}
