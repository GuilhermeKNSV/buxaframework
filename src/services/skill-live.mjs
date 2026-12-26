import { readPlay, withPlay, chargeOf, comboFresh, bounces, weaker, cheaper, overcastCosts } from "../core/items/play.mjs";
import { itemPlus, masteryDiscount } from "../core/items/live.mjs";
import { timesScale, addScale } from "../core/options/plus.mjs";

/**
 * Special rules of skills, acting (owner 2026-12-22). It answers services/item-use at each step of a use (setSpecial) and
 * keeps what goes on for some turns on the actor (core/items/play): a cast on its way, a held charge, a channel.
 * `act` tells a use what it is part of: { kind: "release" (a cast or charge goes off) | "repeat" (a channel's next turn),
 * charge, picked: [actor uuid], targets: [token uuid] }.
 * deps: { gateway, moduleId, fightOf(actor), isCopy(item, uuid), rulesOf(item), flagsOf(item), roll(formula), hpId(),
 *         labelOf(actor, resource), confirm(item, { short, n, label }) → bool,
 *         refuse(item, rules, [actor uuid]) → why these may not be the targets of its area (a taunt) | null, place(item, rule) → [{ id, uuid, actor }] | null,
 *         around(actor) → { from, all: [{ id, uuid, actor, name, x, y, disposition }], grid } | null, targets() → [token uuid],
 *         aim([token uuid]), say(actor, key, data), now() }
 */
export function createSkillLive({ gateway, moduleId, fightOf, isCopy, rulesOf, flagsOf, roll, hpId, labelOf, confirm, place, around, targets, aim, say, refuse = () => null, now = Date.now }) {
  const flagOf = (actor) => actor?._source?.flags?.[moduleId]?.play;
  const stateOf = (actor) => readPlay(flagOf(actor), fightOf(actor)?.id ?? null);
  const set = (actor, key, part) => { const f = fightOf(actor); return gateway.updateFlag(actor, "play", (cur) => withPlay(cur, f?.id ?? null, key, part), { context: { action: `skill-${key}` } }); };
  const started = (kind) => ({ stop: { ok: true, started: kind, result: null, changes: [], effects: [], offers: [], group: null, won: null } });

  // What each actor used last on this client, for combos.
  const last = new Map();
  const comboReady = (item, rules) => {
    const c = itemPlus(rules, "combo");
    const l = c && item.actor ? last.get(item.actor.uuid) : null;
    return l && l.id !== item.id && comboFresh(l, fightOf(item.actor), now()) && (l.ids.includes(c.after)) ? c : null;
  };

  /** A second click on something held or ready is its release. */
  function resume(item) {
    const s = item.actor ? stateOf(item.actor) : {};
    const round = fightOf(item.actor)?.round ?? 0;
    if (s.cast?.item === item.id && round >= s.cast.ready) return { kind: "release", part: "cast", group: s.cast.group, more: s.cast.more, charge: s.cast.charge ?? 0 };
    const hold = s.hold?.item === item.id ? itemPlus(rulesOf(item), "hold") : null;
    return hold ? { kind: "release", part: "hold", group: s.hold.group, more: s.hold.more, charge: chargeOf(s.hold, round, hold.max) } : null;
  }
  /** What this use adds to the numbers. */
  function raise(item, rules, act) {
    const h = act?.charge > 0 ? itemPlus(rules, "hold") : null;
    const c = comboReady(item, rules);
    return h || c ? addScale(h && timesScale(h, act.charge), c && timesScale(c, 1)) : null;
  }

  function gate(item, _rules, { followUp = false, act = null } = {}) {
    if (!item.actor || followUp || act) return null;
    const cast = stateOf(item.actor).cast;
    return cast ? { ok: false, reason: "casting", name: item.actor.items.get(cast.item)?.name ?? "" } : null;
  }

  /** After the dice group is chosen, before anything is paid: hold, aim an area, start a cast. → { stop } | { picked } */
  async function before(item, rules, group, { act = null, more = 0, followUp = false } = {}) {
    if (act?.kind === "repeat") { aim(act.targets ?? []); return { picked: act.picked?.length ? act.picked : undefined }; }
    const fight = item.actor ? fightOf(item.actor) : null;
    const part = { item: item.id, group: group?.id ?? null, more, fight: fight?.id };
    if (!followUp && fight && !act && itemPlus(rules, "hold")) { await set(item.actor, "hold", { ...part, round: fight.round }); return started("hold"); }
    const cast = followUp ? null : itemPlus(rules, "cast");
    if (cast && fight && act?.part !== "cast") {
      await gateway.updateFlag(item.actor, "play", (cur) => withPlay(withPlay(cur, fight.id, "hold", null), fight.id, "cast", { ...part, charge: act?.charge ?? 0, ready: fight.round + cast.turns }), { context: { action: "skill-cast" } });
      say(item.actor, "castStart", { name: item.actor.name, item: item.name });
      return started("cast");
    }
    const area = itemPlus(rules, "area");
    if (!area || followUp) return {};
    const got = await place(item, area);
    if (!got?.length) return { stop: { ok: false, reason: "cancelled" } };
    const picked = [...new Set(got.map((t) => t.actor.uuid))];
    const no = refuse(item, rules, picked);
    if (no) return { stop: no };
    aim(got.map((t) => t.uuid));
    return { picked };
  }

  /** What is asked for, before it is priced: a channel's next turn costs what the channel costs; a combo can be free. */
  function price(item, rules, costs, { act = null } = {}) {
    if (act?.kind === "repeat") { const c = itemPlus(rules, "channel"); return c?.resource ? [{ resource: c.resource, kind: "flat", amount: c.amount }] : []; }
    return comboReady(item, rules)?.free ? [] : costs;
  }
  /** The priced costs: cheaper by mastery; what is missing can be overcast. → { costs } | { stop } */
  async function settle(item, rules, priced, { have, act = null }) {
    const costs = act?.kind === "repeat" ? priced : cheaper(priced, masteryDiscount(rules, flagsOf(item)));
    const o = itemPlus(rules, "overcast");
    const short = o ? costs.find((c) => have(c.resource) < c.amount) : null;
    if (!short) return { costs };
    const id = o.resource || hpId();
    const res = id && id !== short.resource ? overcastCosts(costs, o, id, have) : null;
    if (!res) return { costs };
    if (!(await confirm(item, { short: labelOf(item.actor, short.resource), n: res.swap, label: labelOf(item.actor, id) }))) return { stop: { ok: false, reason: "cancelled" } };
    return { costs: res.costs };
  }

  /** Bounces: who else is hit, once the first targets are known; effects on others land on them too. → { plan, jumps } */
  function spread(item, rules, plan) {
    const b = itemPlus(rules, "bounce");
    const map = b && item.actor ? around(item.actor) : null;
    if (!map) return { plan, jumps: [] };
    const me = item.actor.uuid;
    const hit = map.all.filter((t) => targets().includes(t.uuid) && t.actor.uuid !== me);
    if (!hit.length) return { plan, jumps: [] };
    // It jumps among the side it was used on, never to its user.
    const side = hit.at(-1).disposition;
    const jumps = bounces(hit.map((t) => t.id), map.all.filter((t) => t.actor.uuid !== me && (hit.includes(t) || t.disposition === side)), { n: b.n, range: b.range, grid: map.grid });
    const more = [...new Set(jumps.map((t) => t.actor.uuid))];
    const next = Array.isArray(plan) && more.length ? plan.map((p) => (p.targets.some((u) => u !== me) ? { ...p, targets: [...new Set([...p.targets, ...more])] } : p)) : plan;
    return { plan: next, jumps: jumps.map((t, i) => ({ name: t.name, uuid: t.uuid, k: i + 1, less: b.less })) };
  }
  /** One more roll card per bounce, weaker each time. */
  async function extra(jumps, { total, purpose, won }) {
    if (!jumps.length || won === false || purpose === "check" || !(total > 0)) return [];
    const out = [];
    for (const j of jumps) { const n = weaker(total, j.less, j.k); if (n > 0) out.push({ roll: await roll(String(n)), label: `→ ${j.name}`, purpose }); }
    return out;
  }

  /** After a use: what was held or cast is done, a channel starts, another action ends it, and the next combo is open. */
  async function after(item, rules, group, { act = null, more = 0, picked = null } = {}) {
    const actor = item.actor;
    if (!actor) return;
    const fight = fightOf(actor);
    const s = stateOf(actor);
    if (act?.kind !== "repeat") last.set(actor.uuid, { id: item.id, ids: [item.uuid, ...isCopy.sources(item)], fight: fight?.id ?? null, round: fight?.round ?? 0, at: now() });
    if (act?.part) await set(actor, act.part, null);
    if (s.channel && s.channel.item !== item.id && itemPlus(rulesOf(actor.items.get(s.channel.item)), "channel")?.act !== false) await endChannel(actor);
    const c = act?.kind === "repeat" ? null : itemPlus(rules, "channel");
    if (c && fight) await set(actor, "channel", { item: item.id, group: group?.id ?? null, more, targets: targets(), picked: picked ?? null, left: c.turns || null, fight: fight.id });
  }
  async function endChannel(actor) {
    const c = stateOf(actor).channel;
    if (!c) return;
    await set(actor, "channel", null);
    say(actor, "channelEnd", { name: actor.name, item: actor.items.get(c.item)?.name ?? "" });
  }

  /** The actor's turn starts: a cast that is ready goes off, a channel goes on. use(item, o) → the use's result */
  async function turnStarts(actor, use) {
    const s = stateOf(actor);
    const round = fightOf(actor)?.round ?? 0;
    if (s.cast && round >= s.cast.ready) {
      const item = actor.items.get(s.cast.item);
      const res = item ? await use(item, {}) : { ok: false, reason: "missing" };
      // Closing the pointer keeps it ready (its pill, or the skill itself, lets it go); anything else ends it.
      if (!res.ok && res.reason !== "cancelled") await set(actor, "cast", null);
    }
    if (!s.channel) return;
    const item = actor.items.get(s.channel.item);
    const rule = item ? itemPlus(rulesOf(item), "channel") : null;
    const left = s.channel.left === null ? null : s.channel.left - 1;
    const res = rule ? await use(item, { group: s.channel.group, act: { kind: "repeat", targets: s.channel.targets ?? [], picked: s.channel.picked ?? null } }) : { ok: false };
    if (!res.ok || left === 0) return void (await endChannel(actor));
    if (stateOf(actor).channel) await set(actor, "channel", { ...s.channel, left });
  }
  /** Damage breaks a cast that says so; falling ends everything. */
  async function hurt(actor, down) {
    const s = stateOf(actor);
    const item = s.cast ? actor.items.get(s.cast.item) : null;
    if (s.cast && (down || !item || itemPlus(rulesOf(item), "cast")?.hurt !== false)) { await set(actor, "cast", null); say(actor, "castBroken", { name: actor.name, item: item?.name ?? "" }); }
    if (down && s.hold) await set(actor, "hold", null);
    if (down) await endChannel(actor);
  }
  async function moved(actor) {
    const c = stateOf(actor).channel;
    if (c && itemPlus(rulesOf(actor.items.get(c.item)), "channel")?.move !== false) await endChannel(actor);
  }
  const stop = (actor, key) => (key === "channel" ? endChannel(actor) : set(actor, key, null));

  /** What goes on for this actor, for the pills: [{ key, item, left?, charge?, ready }] */
  function status(actor) {
    const s = stateOf(actor);
    const round = fightOf(actor)?.round ?? 0;
    const out = [];
    const it = (p) => actor.items.get(p.item);
    if (s.cast && it(s.cast)) out.push({ key: "cast", item: it(s.cast), left: Math.max(0, s.cast.ready - round), ready: round >= s.cast.ready });
    if (s.hold && it(s.hold)) { const h = itemPlus(rulesOf(it(s.hold)), "hold"); out.push({ key: "hold", item: it(s.hold), charge: chargeOf(s.hold, round, h?.max ?? 0), max: h?.max ?? 0, ready: true }); }
    if (s.channel && it(s.channel)) out.push({ key: "channel", item: it(s.channel), left: s.channel.left, ready: false });
    if (last.has(actor.uuid)) for (const i of actor.items) if (flagsOf(i).item?.plus?.combo && comboReady(i, rulesOf(i))) out.push({ key: "combo", item: i, ready: true });
    return out;
  }
  return { resume, raise, gate, before, price, settle, spread, extra, after, turnStarts, hurt, moved, stop, status, comboReady, actors: () => [...last.keys()] };
}
