import { liveTarget } from "../core/gives/retired.mjs";
import { isEquippedSource } from "../core/equipment/equip-mark.mjs";
import { hasResource } from "../core/progression/holders.mjs";
import { enabledResources } from "../core/items/things.mjs";
import { readPlayedRules } from "../core/items/played.mjs";
import { playsLive } from "../core/items/live.mjs";
import { readNpc, applyOverride } from "../core/npc/npc.mjs";
import { MODULE_ID } from "../data/module.mjs";
import { readLedger, levelOf, availableOf, awardsOf, spentOf, POOLS, addAward, addSpend, removeSpend } from "../core/progression/ledger.mjs";
import { spendPoints, refundPoints, changeLevel, claimRebirth, recalculate } from "../core/progression/actions.mjs";
import { attributeState, proficiencyState } from "../core/progression/stats.mjs";
import { resourceState, editResource as editResourceMath, levelResourceChange, LINK_PATHS, baseMaxFor } from "../core/progression/resources.mjs";
import { getPath } from "../core/forms.mjs";
import { readInstance, instanceIncreases } from "../core/effects/instances.mjs";
import { readLoadout, slottedSkillIds, skillFacts, isSkillKind } from "../core/skills/skills.mjs";
import { readDna, activeIds, dnaGate } from "../core/dna/dna.mjs";
import { readForms, activeFormIds, isFormKind } from "../core/forms/forms.mjs";
import { ABILITIES } from "../core/progression/config.mjs";
import { evaluateCalculated, refKey, parseFormula, evaluate } from "../core/formula/formula.mjs";
import { resolverFor, formulaNames, resourceMaxFormula } from "../core/progression/calculated.mjs";

const ABILITIES_SET = new Set(ABILITIES);

/**
 * Progression on actors (ADR 0007, spec progression). All writes go through the gateway:
 * the ledger flag is revision-checked and retried once on a stale read; the dnd5e ability
 * values and resource paths are a one-way projection written after it (R2, I7).
 *
 * deps: { gateway, getConfig() → normalized progression config, getUser() → { isGM },
 *         now() → ms, events?, logger }
 */
export function createProgression({ gateway, getConfig, getUser, now = () => Date.now(), events, logger }) {
  const ledgerOf = (actor) => readLedger(actor._source?.flags?.[MODULE_ID]?.progression).ledger;
  // Other features that add increases (board 59: skill tree stat rewards). fn(actor) → [{ inc, from: { uuid, name, img } }]
  const sources = [];
  // Special rules (services/item-live): the rules one copy plays with (upgraded, broken, "only while…").
  let live = null;

  /** Active item increases on an actor, keyed by "kind:id" (value field only). */
  function bonusIndex(actor) {
    const index = new Map();
    // Resources this actor's items and skills enable (owner 2026-11-23).
    const enabled = new Set();
    // Increases of an attribute's modifier are kept apart ("mod:<id>"): they change the modifier, not the value.
    const add = (raw, item) => {
      // Owner 2026-12-05: old armor class gives count as damage reduction.
      const inc = liveTarget(raw.target) === raw.target ? raw : { ...raw, target: liveTarget(raw.target) };
      const field = inc.target.field ?? "value";
      // Board 95 A: category bonuses are kept per part: bonusFor("category", "<id>:damage"), bonusFor("against", "<id>:damage").
      if (inc.target.kind === "category" || inc.target.kind === "against") {
        const k = `${inc.target.kind}:${inc.target.key}:${field}`;
        if (!index.has(k)) index.set(k, []);
        return void index.get(k).push({ inc, item });
      }
      if (field !== "value" && !(field === "mod" && inc.target.kind === "attribute")) return;
      const key = field === "mod" ? `mod:${inc.target.key}` : `${inc.target.kind}:${inc.target.key}`;
      if (!index.has(key)) index.set(key, []);
      index.get(key).push({ inc, item });
    };
    // Skills in the Skills panel count as equipped (board 57 A), as for their equipped effects (effect-instances).
    const slotted = slottedSkillIds(readLoadout(actor._source?.flags?.[MODULE_ID]?.skills),
      [...(actor.items ?? [])].map((it) => skillFacts(it.id, it._source?.flags?.[MODULE_ID])));
    const dnaActive = activeIds(readDna(actor._source?.flags?.[MODULE_ID]?.dna), (actor.items?.contents ?? [...(actor.items ?? [])]).map((i) => i.id));
    const formsOn = activeFormIds(readForms(actor._source?.flags?.[MODULE_ID]?.forms));
    for (const item of actor.items ?? []) {
      const base = readPlayedRules(item._source?.flags?.[MODULE_ID]);
      const rules = live && playsLive(base) ? live(item, base) : base;
      const quantity = item._source?.system?.quantity ?? 1;
      if (!rules || !(quantity > 0)) continue;
      // DNA (ADR 0017): counts only while active in a header field, and then as equipped.
      const gate = dnaGate(rules.kind, item.id, dnaActive);
      if (gate.skip) continue;
      // Board 95: a form counts only while it is on, and then as equipped.
      if (isFormKind(rules.kind) && !formsOn.has(item.id)) continue;
      const equipped = gate.equipped || isFormKind(rules.kind) || isEquippedSource(item._source) || (isSkillKind(rules.kind) && slotted.has(item.id));
      for (const inc of rules.increases) {
        if (inc.activation === "equipped" && !equipped) continue;
        add(inc, item);
      }
      for (const r of enabledResources([{ things: rules.things, equipped, quantity }])) enabled.add(r);
    }
    // Applied effects (M5-6): their modifiers count like item increases, times their stacks; a disabled one is off.
    for (const ae of actor.effects ?? []) {
      if (ae.disabled === true) continue;
      const inst = readInstance(ae._source?.flags?.[MODULE_ID]?.effect ?? ae.flags?.[MODULE_ID]?.effect);
      if (!inst) continue;
      for (const inc of instanceIncreases(inst)) add(inc, { uuid: ae.uuid, name: inst.name, img: inst.img, effect: true });
    }
    for (const fn of sources) for (const e of fn(actor) ?? []) add(e.inc, { ...e.from, effect: true });
    return {
      enabled,
      /** Board 95 A: every category / against increase (for the item use pipeline). */
      categoryIncs: () => [...index.entries()].filter(([k]) => k.startsWith("category:") || k.startsWith("against:")).flatMap(([, v]) => v.map((e) => ({ ...e.inc, from: e.item?.name ?? "" }))),
      bonusFor: (kind, id) => (index.get(`${kind}:${id}`) ?? []).map((e) => e.inc),
      listFor: (kind, id) => (index.get(`${kind}:${id}`) ?? []).map((e) => ({
        uuid: e.item.uuid, name: e.item.name, img: e.item.img ?? e.item._source?.img ?? "", passive: e.inc.activation === "passive" && !e.item.effect, effect: e.item.effect === true, mode: e.inc.mode, value: e.inc.value,
        label: (e.inc.style?.label ?? "").trim() || null,
        amount: e.inc.mode === "percent" ? `${e.inc.value}%` : e.inc.value
      })),
      sourcesFor: (id) => (index.get(`attribute:${id}`) ?? [])
        .filter((e) => e.inc.mode === "flat" && e.inc.value > 0)
        .map((e) => ({ uuid: e.item.uuid, name: e.item.name, amount: e.inc.value }))
    };
  }

  /**
   * Where a resource lives on this actor. Owner 2026-12-02 (max edits did nothing on NPC sheets): dnd5e gives only
   * characters the primary / secondary / tertiary slots; an NPC's resources are legendary actions and lair only, so a
   * write there is dropped. NPCs, bosses, mobs and summons keep those resources in Buxa's actor flag instead.
   */
  const linkOf = (actor, res) => (["primary", "secondary", "tertiary"].includes(res.link) && actor?.type !== "character" ? "buxa" : res.link);
  // Owner 2026-12-05: an NPC's max the GM typed wins over a formula max (players keep the formula).
  const npcMaxOf = (actor) => { const f = actor?.type === "npc" ? actor._source?.flags?.[MODULE_ID]?.npcMax : null; return f?.schemaVersion === 1 && f.values && typeof f.values === "object" ? f.values : {}; };
  function storedResource(actor, res) {
    if (linkOf(actor, res) === "buxa") return actor._source?.flags?.[MODULE_ID]?.resources?.[res.id];
    const p = LINK_PATHS[res.link];
    return { value: getPath(actor._source, p.value), max: getPath(actor._source, p.max) };
  }

  const gmPowerOf = (actor) => { const p = Number(actor._source?.flags?.[MODULE_ID]?.power?.value); return Number.isFinite(p) ? p : 0; };

  /** Everything the sheet needs, derived; nothing here writes. */
  function state(actor) {
    const cfg = getConfig();
    const ledger = ledgerOf(actor);
    const { bonusFor, listFor, enabled } = bonusIndex(actor);
    const attributes = {};
    // GM overrides on NPCs (M7, sheets R22–R23): applied before proficiencies so linked modifiers follow them.
    const overrides = actor.type === "npc" ? readNpc(actor._source?.flags?.[MODULE_ID]?.npc).overrides : {};
    for (const a of cfg.attributes) attributes[a.id] = { ...applyOverride(attributeState(cfg, a, ledger, bonusFor("attribute", a.id), bonusFor("mod", a.id)), overrides[a.id], a), sources: listFor("attribute", a.id), modSources: listFor("mod", a.id) };
    const proficiencies = cfg.proficiencies.entries.filter((p) => p.enabled)
      .map((p) => proficiencyState(cfg, p, ledger, attributes, bonusFor("proficiency", p.id)));
    // Only the resources this actor has (everyone's, chosen for it, or enabled by what it wears).
    const resources = cfg.resources.filter((r) => hasResource(r, actor.id, enabled)).map((r) => ({ ...resourceState(r, storedResource(actor, r), bonusFor("resource", r.id)), sources: listFor("resource", r.id) }));
    const pools = {};
    for (const pool of POOLS) pools[pool] = { awards: awardsOf(ledger, cfg, pool), spent: spentOf(ledger, pool), available: availableOf(ledger, cfg, pool) };
    const level = levelOf(ledger, cfg);
    // ADR 0018: calculated values (named formulas) from this character's numbers.
    // ADR 0018: a custom progression (Power Level) replaces the Level where it shows and in formulas ({lv}).
    const custom = cfg.level.custom?.enabled ? cfg.level.custom : null;
    const gmPower = gmPowerOf(actor);
    const base = { attributes, resources, proficiencies, level, progression: custom?.source === "gm" ? gmPower : level };
    const { values, problems } = evaluateCalculated(cfg.calculated ?? [], resolverFor(base));
    const calculated = (cfg.calculated ?? []).map((c) => ({ id: c.id, label: c.label, tag: c.tag, show: c.show !== false, value: values[c.id] ?? 0, problem: problems[c.id] ?? null }));
    // ADR 0018: a resource whose max is a formula (Vida = 10 + RES × 2); item bonuses still add on top.
    const scope = resolverFor(base, values);
    const gmMax = npcMaxOf(actor);
    for (const r of cfg.resources) {
      const maxFormula = resourceMaxFormula(r);
      if (!maxFormula) continue;
      if (Number.isFinite(gmMax[r.id])) {
        const j = resources.findIndex((x) => x.id === r.id);
        if (j >= 0) resources[j] = { ...resourceState(r, { value: storedResource(actor, r)?.value, max: gmMax[r.id] }, bonusFor("resource", r.id)), sources: resources[j].sources };
        continue;
      }
      const i = resources.findIndex((x) => x.id === r.id);
      const parsed = parseFormula(maxFormula);
      if (i < 0 || !parsed.ok || !parsed.ast) continue;
      const formulaMax = Math.max(0, Math.floor(evaluate(parsed.ast, scope) + 1e-9));
      resources[i] = { ...resourceState(r, { value: storedResource(actor, r)?.value, max: formulaMax }, bonusFor("resource", r.id)), sources: resources[i].sources, formulaMax };
    }
    // ADR 0018: a proficiency whose bonus is a formula (instead of points and its attribute).
    for (const p of cfg.proficiencies.entries) {
      if (p.modSource !== "formula" || !p.modFormula) continue;
      const i = proficiencies.findIndex((x) => x.id === p.id);
      const parsed = parseFormula(p.modFormula);
      if (i < 0 || !parsed.ok || !parsed.ast) continue;
      proficiencies[i] = { ...proficiencies[i], modifier: Math.floor(evaluate(parsed.ast, scope) + 1e-9), formula: true };
    }
    let power = null;
    if (custom) {
      const parsed = custom.source === "formula" ? parseFormula(custom.formula ?? "") : null;
      const value = custom.source === "gm" ? gmPower : parsed?.ok && parsed.ast ? Math.floor(evaluate(parsed.ast, scope) + 1e-9) : 0;
      power = { label: custom.label, value, gm: custom.source === "gm" };
    }
    return { cfg, ledger, level, attributes, proficiencies, resources, pools, calculated, calcValues: values, power, progression: power ? power.value : level };
  }

  /**
   * Numbers an item's dice and formulas read (ADR 0018): dnd5e abilities as before, plus Buxa attributes by id (a
   * Buxa-only one always; a D&D-linked one also by id). Owner 2026-12-05: a dnd5e key linked to a Buxa attribute reads
   * that attribute's own value and modifier (the ones on the sheet), not dnd5e's (value − 10) / 2.
   * proficiency modifiers, and the formula scope ({ resolve, nameOf }).
   */
  function diceStats(actor) {
    if (!actor) return null;
    let st;
    try { st = state(actor); } catch { return null; }
    const attributes = {};
    // Board 109 A: names ride along so a roll can say where each added number comes from.
    const linked = new Map(st.cfg.attributes.filter((a) => a.ability && a.ability !== "none" && st.attributes[a.id]).map((a) => [a.ability, a]));
    for (const [k, a] of Object.entries(actor.system?.abilities ?? {})) {
      const b = linked.get(k);
      attributes[k] = b ? { value: st.attributes[b.id].value, mod: st.attributes[b.id].modifier, dice: st.attributes[b.id].dice, label: b.label } : { value: a.value, mod: a.mod, label: k.toUpperCase() };
    }
    for (const a of st.cfg.attributes) if (a.ability === "none" || !(a.id in attributes)) attributes[a.id] = { value: st.attributes[a.id].value, mod: st.attributes[a.id].modifier, dice: st.attributes[a.id].dice, label: a.label };
    const proficiencies = Object.fromEntries(st.proficiencies.map((p) => [p.id, { mod: p.modifier, label: p.label }]));
    const names = new Map(formulaNames(st.cfg).map((n) => [n.ref, n.label]));
    return { attributes, proficiencies, formula: { resolve: resolverFor(st, st.calcValues), nameOf: (r) => names.get(refKey(r)) ?? "?" } };
  }

  /**
   * Write a new ledger computed from the current one; one retry when someone else wrote first. Writes for one actor
   * run one at a time on this client: quick clicks each plan on the ledger the previous one wrote (none lost as busy).
   */
  const queues = new Map();
  function commit(actor, compute, action) {
    const key = actor?.uuid ?? actor;
    const run = (queues.get(key) ?? Promise.resolve()).then(() => commitNow(actor, compute, action));
    const tail = run.catch(() => {});
    queues.set(key, tail);
    tail.then(() => { if (queues.get(key) === tail) queues.delete(key); });
    return run;
  }
  async function commitNow(actor, compute, action) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const current = ledgerOf(actor);
      const result = compute(current);
      if (!result.ok) return result;
      const res = await gateway.updateFlag(actor, "progression", () => result.ledger, {
        expectedRev: actor._source?.flags?.[MODULE_ID]?.progression?.rev ?? 0,
        context: { action }
      });
      // A preUpdate hook that cancels the write saved nothing: not a success (no projection, no event).
      if (res.ok && !res.cancelled) {
        await project(actor);
        events?.emit?.("progression:changed", { actor, action, result });
        return result;
      }
      if (res.reason !== "stale") return { ok: false, reason: "write-failed" };
    }
    return { ok: false, reason: "busy" };
  }

  /** dnd5e ability values follow invested points; never read back (R2, I7). */
  async function project(actor) {
    const cfg = getConfig();
    const st = state(actor);
    const abilities = {};
    for (const a of cfg.attributes) {
      const v = st.attributes[a.id].projection;
      if (!ABILITIES_SET.has(a.ability)) continue; // ADR 0018: Buxa-only attributes stay in Buxa.
      abilities[a.ability] = { value: Math.max(abilities[a.ability]?.value ?? 0, v) };
    }
    // ADR 0018: formula maxima are stored where the resource lives, so dnd5e (HP) and other modules see them.
    // Only what differs is written: recalc projects on every bonus change, and a no-op update would loop through updateActor.
    for (const [k, v] of Object.entries(abilities)) if (actor._source?.system?.abilities?.[k]?.value === v.value) delete abilities[k];
    const changes = Object.keys(abilities).length ? { system: { abilities } } : {};
    const flagRes = {};
    for (const r of st.resources) {
      if (r.formulaMax === undefined) continue;
      const res = cfg.resources.find((x) => x.id === r.id);
      const stored = storedResource(actor, res) ?? {};
      if (stored.max === r.formulaMax) continue;
      if (linkOf(actor, res) === "buxa") flagRes[res.id] = { ...stored, max: r.formulaMax };
      else setNested(changes, LINK_PATHS[res.link].max, r.formulaMax);
    }
    if (Object.keys(flagRes).length) await gateway.updateFlag(actor, "resources", (cur) => ({ ...(cur ?? {}), ...flagRes }), { context: { action: "progression-projection" } });
    if (!Object.keys(changes).length) return { ok: true, changed: false };
    return gateway.update(actor, changes, { context: { action: "progression-projection" } });
  }

  const ctx = () => ({ isGM: getUser()?.isGM === true });

  async function spend(actor, { pool, target, amount }) {
    const cfg = getConfig();
    const { bonusFor } = bonusIndex(actor);
    return commit(actor, (l) => spendPoints(cfg, l, { pool, target, amount, at: now() }, bonusFor), "progression-spend");
  }

  async function refund(actor, { pool, target, amount }) {
    const cfg = getConfig();
    const { bonusFor } = bonusIndex(actor);
    return commit(actor, (l) => refundPoints(cfg, l, { pool, target, amount }, ctx(), bonusFor), "progression-refund");
  }

  function canChangeLevel(actor) {
    const cfg = getConfig();
    return ctx().isGM || (cfg.level.permission === "owner" && actor.isOwner === true);
  }

  /** The level a character has in Buxa (dnd5e's own stays 0), or its custom progression; null: an NPC, no level. */
  // Items that grow with their owner ask for it while the bonuses are being worked out: it is read straight from the
  // ledger, and only a formula Power Level needs the whole state (once; inside that, the plain level counts).
  let asking = false;
  function playedLevel(actor) {
    if (actor?.type !== "character") return null;
    const cfg = getConfig();
    const custom = cfg.level.custom?.enabled ? cfg.level.custom.source : null;
    if (custom === "gm") return gmPowerOf(actor);
    if (custom !== "formula" || asking) return levelOf(ledgerOf(actor), cfg);
    asking = true;
    try { return state(actor).progression; } finally { asking = false; }
  }

  /** Preview a level change without writing (level-down dialog, R14). */
  function previewLevel(actor, level, prefer = []) {
    const cfg = getConfig();
    const { bonusFor } = bonusIndex(actor);
    return changeLevel(cfg, ledgerOf(actor), level, { prefer }, bonusFor);
  }

  async function setLevel(actor, level, prefer = []) {
    if (!canChangeLevel(actor)) return { ok: false, reason: "not-allowed" };
    const cfg = getConfig();
    const { bonusFor } = bonusIndex(actor);
    const res = await commit(actor, (l) => changeLevel(cfg, l, level, { prefer }, bonusFor), "progression-level");
    if (res.ok) await applyResourceGrowth(actor, res.from, res.to);
    return res;
  }

  async function applyResourceGrowth(actor, from, to) {
    const cfg = getConfig();
    const changes = {};
    const { bonusFor } = bonusIndex(actor);
    for (const cr of cfg.resources) {
      // A max that follows a formula is already projected for the new level: no per-level gain (the setting is hidden then).
      const r = resourceMaxFormula(cr) ? { ...cr, levelUp: { ...cr.levelUp, maxGain: 0 } } : cr;
      const ch = levelResourceChange(r, storedResource(actor, r), from, to, bonusFor("resource", r.id));
      if (!ch) continue;
      if (linkOf(actor, r) === "buxa") {
        await gateway.updateFlag(actor, "resources", (cur) => ({ ...(cur ?? {}), [r.id]: { max: ch.max, value: ch.value } }), { context: { action: "progression-resource" } });
      } else {
        const p = LINK_PATHS[r.link];
        setNested(changes, p.max, ch.max);
        setNested(changes, p.value, ch.value);
      }
    }
    if (Object.keys(changes).length) await gateway.update(actor, changes, { context: { action: "progression-resource" } });
  }

  async function rebirth(actor, attrId) {
    const cfg = getConfig();
    const { bonusFor, sourcesFor } = bonusIndex(actor);
    return commit(actor, (l) => claimRebirth(cfg, l, attrId, { at: now() }, bonusFor, sourcesFor), "progression-rebirth");
  }

  /** After item or config changes: refund shortfalls, revoke unsupported rebirths (R28, answer 17). */
  async function recalc(actor) {
    const cfg = getConfig();
    const { bonusFor } = bonusIndex(actor);
    const preview = recalculate(cfg, ledgerOf(actor), bonusFor);
    // Nothing in the ledger moved, but a bonus may have: formula maxima (HP = 10 + RES×2) still follow (project writes only what differs).
    if (!preview.changed) { await project(actor); return { ok: true, changed: false }; }
    return commit(actor, (l) => ({ ok: true, ...recalculate(cfg, l, bonusFor) }), "progression-recalc");
  }

  /** ADR 0018: the GM sets a character's custom progression (Power Level) when the world says the GM sets it. */
  async function setPower(actor, value) {
    if (!ctx().isGM) return { ok: false, reason: "not-allowed" };
    if (!Number.isFinite(value)) return { ok: false, reason: "bad-amount" };
    const res = await gateway.updateFlag(actor, "power", () => ({ schemaVersion: 1, value: Math.max(0, Math.trunc(value)) }), { context: { action: "power-set" } });
    const saved = res.ok && !res.cancelled;
    if (saved) events?.emit?.("progression:changed", { actor, action: "power-set" });
    return saved ? { ok: true } : { ok: false, reason: "write-failed" };
  }

  /**
   * ADR 0018 (GM drawer): the GM moves an attribute by `delta` points without touching what the player has to spend:
   * a GM award of the same amount goes with the spend (or the refund), in one ledger write.
   * mode "give" adds delta; "set" makes the shown value `amount` (bonuses and rebirth claims inverted to invested points).
   */
  async function gmAttribute(actor, { attrId, mode, amount, note = "GM" }) {
    if (!ctx().isGM) return { ok: false, reason: "not-allowed" };
    if (!Number.isInteger(amount)) return { ok: false, reason: "bad-amount" };
    const cfg = getConfig();
    const st = state(actor);
    const attr = st.attributes[attrId];
    if (!attr) return { ok: false, reason: "unknown-target" };
    const { bonusFor } = bonusIndex(actor);
    let delta = amount;
    if (mode === "set") {
      // The shown value is (invested + flat) × percent, less the points rebirths claimed: invert it to invested points.
      const reb = cfg.attributes.find((a) => a.id === attrId)?.rebirth;
      const want = baseMaxFor(amount + (reb?.enabled ? attr.claimed * reb.maxPoints : 0), bonusFor("attribute", attrId));
      if (want === null) return { ok: false, reason: "bad-amount" };
      delta = Math.max(0, Math.round(want)) - attr.invested;
    }
    if (delta === 0) return { ok: true, changed: false };
    return commit(actor, (l) => {
      const at = now();
      const spent = delta > 0 ? addSpend(l, { pool: "attribute", target: attrId, amount: delta, at }) : removeSpend(l, { pool: "attribute", target: attrId, amount: -delta });
      if (!spent) return { ok: false, reason: "below-zero" };
      return { ok: true, ...recalculate(cfg, addAward(spent, { pool: "attribute", amount: delta, note, at }), bonusFor) };
    }, "gm-attribute");
  }

  async function award(actor, { pool, amount, note }) {
    if (!ctx().isGM) return { ok: false, reason: "not-allowed" };
    if (!Number.isInteger(amount) || amount === 0) return { ok: false, reason: "bad-amount" };
    const cfg = getConfig();
    const { bonusFor } = bonusIndex(actor);
    return commit(actor, (l) => ({ ok: true, ...recalculate(cfg, addAward(l, { pool, amount, note, at: now() }), bonusFor) }), "progression-award");
  }

  /** action "item-price": paid for a use, so nobody was hit (ui/items/skill-setup: reactions, a broken cast). */
  async function editResource(actor, id, field, value, action = "resource-edit") {
    const cfg = getConfig();
    const res = cfg.resources.find((r) => r.id === id);
    if (!res) return { ok: false, reason: "unknown-target" };
    const { bonusFor } = bonusIndex(actor);
    // An NPC whose max is a formula: the typed max is kept as the GM's number (the formula no longer replaces it).
    if (field === "max" && actor.type === "npc" && resourceMaxFormula(res) && Number.isFinite(value) && value >= 0) {
      const base = baseMaxFor(value, bonusFor("resource", id));
      if (base === null) return { ok: true, changed: false };
      const saved = await gateway.updateFlag(actor, "npcMax", (cur) => ({ schemaVersion: 1, values: { ...(cur?.schemaVersion === 1 ? cur.values : {}), [id]: base } }), { context: { action: "resource-edit" } });
      if (saved?.ok === false || saved?.cancelled) return saved?.cancelled ? { ok: false, reason: "write-failed" } : saved;
      const st = state(actor).resources.find((r) => r.id === id);
      const ch = { max: base, ...(res.refillOnMax || (st && st.value > st.max) ? { value: st?.max ?? base } : {}) };
      if (linkOf(actor, res) === "buxa") return gateway.updateFlag(actor, "resources", (cur) => ({ ...(cur ?? {}), [id]: { ...storedResource(actor, res), ...ch } }), { context: { action: "resource-edit" } });
      const changes = {};
      setNested(changes, LINK_PATHS[res.link].max, ch.max);
      if ("value" in ch) setNested(changes, LINK_PATHS[res.link].value, ch.value);
      return gateway.update(actor, changes, { context: { action: "resource-edit" } });
    }
    // A current value is kept within the max the sheet and token card show (formula max, the GM's NPC max): the stored
    // max alone can be missing or stale and clamped every change to 0 (token card bug, owner 2026-12-05).
    const shown = field === "value" ? state(actor).resources.find((r) => r.id === id) : null;
    const ch = shown
      ? (Number.isFinite(value) && Math.min(shown.max, Math.max(0, value)) !== shown.value ? { value: Math.min(shown.max, Math.max(0, value)) } : null)
      : editResourceMath(res, storedResource(actor, res), bonusFor("resource", id), { field, value });
    if (!ch) return { ok: true, changed: false };
    if (linkOf(actor, res) === "buxa") {
      return gateway.updateFlag(actor, "resources", (cur) => ({ ...(cur ?? {}), [id]: { ...storedResource(actor, res), ...ch } }), { context: { action: "resource-edit" } });
    }
    const p = LINK_PATHS[res.link];
    const changes = {};
    if ("max" in ch) setNested(changes, p.max, ch.max);
    if ("value" in ch) setNested(changes, p.value, ch.value);
    return gateway.update(actor, changes, { context: { action } });
  }

  /**
   * Before dnd5e applies damage or healing on a non-player actor: dnd5e must see the HP Buxa shows. An NPC whose
   * stored HP is empty (Buxa falls back to the start max) is 0 / 0 to dnd5e, so every change landed on 0 (owner
   * 2026-12-05, token card). Writes the shown value and max when they differ. Owner 2026-12-05 (a wolf with HP 6 and no
   * max healed or broke on every hit; a player showed 0/20): every actor, players too, since Buxa's HP is the one shown.
   */
  async function syncHp(actor) {
    if (!actor) return { ok: true, changed: false };
    const res = getConfig().resources.find((r) => r.link === "hp");
    const shown = res ? state(actor).resources.find((r) => r.id === res.id) : null;
    if (!shown) return { ok: true, changed: false };
    // dnd5e keeps the base max; Buxa adds its bonuses when the actor is prepared (dnd5e-progression hpForDnd5e).
    // Writing the full max here was a fake heal on every hit (owner 2026-12-13).
    const src = actor._source?.system?.attributes?.hp ?? {};
    if (src.value === shown.value && src.max === shown.baseMax) return { ok: true, changed: false };
    return gateway.update(actor, { system: { attributes: { hp: { value: shown.value, max: shown.baseMax } } } }, { context: { action: "resource-edit" } });
  }

  /** Copy Buxa resource names into dnd5e resource labels (R57). */
  function syncLabels(actor) {
    const changes = {};
    for (const r of getConfig().resources) {
      const p = LINK_PATHS[r.link];
      if (p?.label) setNested(changes, p.label, r.label);
    }
    return gateway.update(actor, changes, { context: { action: "resource-labels" } });
  }

  /** Item sources affecting an attribute, for the breakdown (R85). */
  const sourcesFor = (actor, attrId) => bonusIndex(actor).listFor("attribute", attrId);

  /**
   * Startup check (foundation R57): the active GM re-checks every character in small batches:
   * refunds shortfalls, revokes unsupported rebirths, re-projects dnd5e abilities and labels.
   * A failing actor is logged and skipped; the rest continue.
   */
  async function sweep(actors, { batch = 4 } = {}) {
    let checked = 0;
    let failed = 0;
    for (let i = 0; i < actors.length; i += batch) {
      await Promise.all(actors.slice(i, i + batch).map(async (actor) => {
        try {
          await recalc(actor);
          await project(actor);
          await syncLabels(actor);
          checked += 1;
        } catch (err) {
          failed += 1;
          logger.error(`startup check failed for "${actor.name}"`, err);
        }
      }));
    }
    return { checked, failed };
  }

  /** Active item increases of one kind:key on an actor (e.g. "stat", "damageReduction"). */
  const bonusFor = (actor, kind, key) => bonusIndex(actor).bonusFor(kind, key);
  const categoryIncs = (actor) => bonusIndex(actor).categoryIncs();

  /** Inputs for previewing a config change on this actor (settings window, R54). */
  const impactInput = (actor) => ({ name: actor.name, ledger: ledgerOf(actor), bonusFor: bonusIndex(actor).bonusFor });

  if (!logger) throw new Error("progression service needs a logger");
  const addBonusSource = (fn) => { sources.push(fn); };
  return { playedLevel, syncHp, setLive: (fn) => { live = fn; }, addBonusSource, sweep, bonusFor, categoryIncs, impactInput, sourcesFor, state, diceStats, setPower, gmAttribute, spend, refund, previewLevel, setLevel, canChangeLevel, rebirth, recalc, award, editResource, syncLabels, project };
}

function setNested(obj, path, value) {
  const keys = path.split(".");
  let o = obj;
  for (const k of keys.slice(0, -1)) o = o[k] ??= {};
  o[keys.at(-1)] = value;
}
