import { readPlayedRules } from "../core/items/played.mjs";
import { MODULE_ID } from "../data/module.mjs";
import { readItemRules } from "../core/items/rules.mjs";
import { checkNeeds, compare, chanceHits, ifDamageFormula } from "../core/items/stack-rows.mjs";

/**
 * Items and skills that work with stacks (board 68 C, owner 2026-11-21): the rows of rules.stacks, in order.
 * - Needs are checked before anything is spent (check).
 * - The rows run after the item's own roll and effects (run). On the user, or on a target this user owns, "on use"
 *   rows happen at once; "on hit" rows and rows on someone else wait in the chat card for the GM's Apply / Missed
 *   (confirm), like attached effects. A chance is rolled when the row happens.
 * deps: { effects (effect runtime: list, apply, takeStacks), docs: { targets() → [actor], fromUuid(uuid), user() },
 *   roll(formula) → { total }, now() }
 */
export function createItemStacks({ effects, docs, roll, now = () => Date.now() }) {
  const stackOn = (actor, uuid) => (actor ? effects.list(actor).find((x) => x.instance.template === uuid) ?? null : null);
  const countOn = (actor, uuid) => (actor ? stackOn(actor, uuid)?.instance.stacks ?? 0 : null);
  const actorFor = (item, who) => (who === "user" ? item.actor ?? null : docs.targets()[0] ?? null);
  const nameOf = async (uuid) => (await docs.fromUuid(uuid))?.name ?? "?";
  const rarityOf = async (uuid) => readItemRules((await docs.fromUuid(uuid))?._source?.flags?.[MODULE_ID]?.item)?.rarity ?? "common";

  /** Who a use landed on, as actors. */
  const landedOn = async (uuids) => (await Promise.all((uuids ?? []).map((uuid) => docs.fromUuid(uuid)))).filter(Boolean);

  /** Before the use (o.hit: the actor the pointer picked): → { ok, until } | { ok: false, reason: "stack-needs", row } */
  function check(item, rules, o = {}) {
    const res = checkNeeds(rules?.stacks, (who, uuid) => countOn((who === "target" && o.hit) || actorFor(item, who), uuid));
    return res.ok ? res : { ok: false, reason: "stack-needs", row: res.row, have: res.have };
  }

  /** One give / take on an actor, now. → a card line (effectLine) */
  async function doRow(r, actor, item) {
    const name = await nameOf(r.uuid);
    const base = { name, target: actor.uuid, targetName: actor.name, rarity: await rarityOf(r.uuid) };
    if (r.kind === "give") {
      if (r.chance < 100) {
        const d100 = (await roll("1d100")).total;
        if (!chanceHits(r.chance, d100)) return { ...base, ok: true, missed: true, chance: r.chance, d100 };
      }
      const res = await effects.apply(actor, r.uuid, { via: "api", count: r.n, source: { item: item.uuid, name: item.name } });
      return res.ok ? { ...base, ok: true, stacks: res.stacks, added: res.added, turns: res.turns, chance: r.chance < 100 ? r.chance : null } : { ...base, ok: false, reason: res.reason };
    }
    // take
    const found = stackOn(actor, r.uuid);
    if (!found) return { ...base, ok: true, took: 0 };
    const n = r.n || found.instance.stacks;
    const res = await effects.takeStacks(actor, found.id, n, { force: true, reason: "used" });
    return res.ok ? { ...base, ok: true, took: Math.min(n, found.instance.stacks), left: res.stacks } : { ...base, ok: false, reason: res.reason };
  }

  /** A row waiting in the card for the GM. */
  const waiting = async (r, actor, item, by, extra = {}) => ({
    ok: true, pending: true, id: `s${now().toString(36)}${r.id}`, name: `${await nameOf(r.uuid)}${r.n > 1 ? ` ×${r.n}` : ""}${r.chance < 100 ? ` (${r.chance}%)` : ""}`,
    rarity: await rarityOf(r.uuid), target: actor.uuid, targetName: actor.name, item: item.uuid, by, stack: { row: r.id, ...extra },
    // Sure to land: it can share a line with the item's other ways of giving it (core/effects/waiting).
    ...(r.kind === "give" && r.chance >= 100 ? { uuid: r.uuid, plain: await nameOf(r.uuid), n: r.n } : {})
  });

  /**
   * After the use: the rows (up to `until`, where an unmet "skip" need stops them). → [card line]
   * o.hit: who the use landed on ([uuid]: the pointer's pick, 2026-12-23): "the target" is each of them, before Foundry's own targets.
   */
  async function run(item, rules, until = Infinity, o = {}) {
    const rows = (rules?.stacks ?? []).slice(0, until);
    const out = [];
    const user = docs.user();
    const hit = await landedOn(o.hit);
    for (const r of rows) {
      // A "show only" row is listed on the item, never run (owner 2026-11-29).
      if (r.kind === "need" || r.showOnly) continue;
      const on = r.who === "target" && hit.length ? hit : [actorFor(item, r.who)].filter(Boolean);
      if (!on.length) out.push({ ok: false, name: await nameOf(r.uuid), targetName: "", reason: "no-target" });
      for (const actor of on) await runRow(r, actor, item, user, out);
    }
    return out;
  }

  async function runRow(r, actor, item, user, out) {
    const other = actor !== item.actor;
    if (r.kind === "if") {
      const have = countOn(actor, r.uuid);
      if (!compare(r.cmp, have, r.n)) return;
      const t = r.then ?? {};
      if (t.kind === "damage") {
        const formula = ifDamageFormula(t.formula, t.per, have);
        const total = (await roll(formula)).total;
        out.push({ ok: true, name: await nameOf(r.uuid), stacks: have, targetName: actor.name, rarity: await rarityOf(r.uuid), lines: [{ kind: "roll", formula, total, label: "" }] });
        return;
      }
      const then = t.kind === "give" ? { ...r, kind: "give", uuid: t.uuid, n: t.n, chance: 100, on: "use" } : { ...r, kind: "take", n: 0 };
      if (other && !actor.isOwner) out.push(await waiting(then, actor, item, user.id, { then: true }));
      else out.push(await doRow(then, actor, item));
      return;
    }
    // give / take: "on hit" and rows on someone this user does not own wait for the GM's Apply.
    if (other && (r.on === "hit" || !actor.isOwner || user.isGM !== true)) out.push(await waiting(r, actor, item, user.id));
    else out.push(await doRow(r, actor, item));
  }

  /** GM: Apply on a waiting row. entry: { item, target, by, stack: { row, then } } → card line */
  async function confirm(entry) {
    if (docs.user().isGM !== true) return { ok: false, reason: "not-allowed" };
    const item = await docs.fromUuid(entry?.item);
    const rules = readPlayedRules(item?._source?.flags?.[MODULE_ID]);
    const row = rules?.stacks?.find((r) => r.id === entry?.stack?.row);
    if (!item || !row) return { ok: false, reason: "missing-effect" };
    const actor = await docs.fromUuid(entry.target);
    if (!actor || actor.documentName !== "Actor") return { ok: false, reason: "no-target" };
    const r = entry.stack.then && row.kind === "if"
      ? (row.then?.kind === "give" ? { ...row, kind: "give", uuid: row.then.uuid, n: row.then.n, chance: 100 } : { ...row, kind: "take", n: 0 })
      : row;
    return doRow(r, actor, item);
  }

  return { check, landedOn, run, confirm, countOn };
}
