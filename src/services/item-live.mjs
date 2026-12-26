import { readPlayedRules } from "../core/items/played.mjs";
import { isEquippedSource } from "../core/equipment/equip-mark.mjs";
import { hasPlus } from "../core/options/plus.mjs";
import { USAGE_VERSION } from "../core/items/uses.mjs";
import {
  readLive, itemPlus, liveRules, setBonuses, wearOf, isSpent, isCursed, playsLive, isMasked, holdsOn, nextUpgrade, tryUpgrade, ammoBack, masteryOf
} from "../core/items/live.mjs";

/**
 * Special rules of items, acting (owner 2026-12-22): wear and repair, upgrades, sockets, ammo, binding, curses,
 * identifying, and the raised rules every use and every bonus reads.
 * deps: { gateway, moduleId, inventory, levelOf(actor), stateOf(actor) → what "only while" reads, pay(actor, rule) →
 *         undo(), templateOf(item) → uuid[] it was copied from, fightOf(actor) → { id } | null, say(actor, key, data),
 *         random, logger }
 */
export function createItemLive({ gateway, moduleId, inventory, levelOf, stateOf, numbersOf = null, pay, templateOf, fightOf, say, random = Math.random, logger }) {
  const flagsOf = (item) => item?._source?.flags?.[moduleId] ?? {};
  const rulesOf = (item) => readPlayedRules(flagsOf(item));
  const liveOf = (item) => readLive(flagsOf(item));
  const worn = (item) => isEquippedSource(item._source);
  const items = (actor) => [...(actor?.items ?? [])];
  const isCopy = (item, uuid) => Boolean(uuid) && templateOf(item).includes(uuid);
  const quantityOf = (item) => item._source?.system?.quantity ?? 1;
  const setLive = (item, change, action, rest = null) => gateway.update(item, { flags: { [moduleId]: { ...rest, live: { ...(flagsOf(item).live ?? {}), ...change } } } }, { context: { action } });

  /** The rules a copy plays with. more: raises of one use. */
  // numbers: false while the holder's own numbers are being worked out (a max that follows them would ask for them again).
  function rules(item, base = rulesOf(item), more = null, { numbers = true } = {}) {
    if (!base || (!playsLive(base) && !more)) return base;
    const resolve = numbers && base.uses?.maxPlus && item.actor ? (r) => numbersOf?.(item.actor)?.formula?.resolve?.(r) ?? 0 : null;
    return liveRules(base, flagsOf(item), { level: itemPlus(base, "grows") ? levelOf(item.actor) : null, now: () => stateOf(item.actor), more, resolve });
  }

  /** Everything put on, for sets. */
  const wornList = (actor) => items(actor).filter((i) => worn(i) && hasPlus(flagsOf(i).item)).map((i) => ({ name: flagsOf(i).masked ?? i.name, uuid: i.uuid, img: i.img, rules: rulesOf(i), flags: flagsOf(i) })).filter((w) => w.rules && !isSpent(w.rules, w.flags));
  const source = (actor) => setBonuses(wornList(actor));

  // ── Wear ──────────────────────────────────────────────────────────────────────────────────────────────────────
  async function wear(item, why) {
    const base = rulesOf(item);
    const w = wearOf(base, liveOf(item));
    if (!w || w.left <= 0 || (w.rule.on !== "both" && w.rule.on !== why)) return;
    const breaks = w.left === 1;
    await setLive(item, { wear: liveOf(item).wear + 1 }, "item-wear", breaks ? { broken: true } : null);
    if (breaks) say(item.actor, "broke", { item: item.name });
  }
  /** A hit taken wears what is put on. */
  async function wasHit(actor) { for (const i of items(actor)) if (hasPlus(flagsOf(i).item) && worn(i)) await wear(i, "hit"); }

  /** Pays, then does it; what was paid comes back when the write fails. */
  async function paid(actor, rule, write) {
    let undo = async () => {};
    if (rule.pay !== "none") { try { undo = await pay(actor, rule); } catch (error) { return { ok: false, reason: error?.message ?? "cannot-afford" }; } }
    let res;
    try { res = await write(); } catch (error) { logger.error("special rule could not be written", error); res = { ok: false }; }
    if (res?.ok !== false && !res?.cancelled) return { ok: true };
    await undo();
    return { ok: false, reason: "write-failed" };
  }
  /** free: the GM mends it for nothing. */
  async function repair(item, { free = false } = {}) {
    const w = wearOf(rulesOf(item), liveOf(item));
    if (!w && !free) return { ok: false, reason: "not-worn-out" };
    // An item its last charge broke comes back charged.
    const full = rulesOf(item)?.uses?.onExhaust === "break" ? { usage: { ...(flagsOf(item).usage ?? {}), schemaVersion: USAGE_VERSION, used: 0 } } : {};
    if (!free && w.rule.pay === "none") return { ok: false, reason: "no-repair" };
    const write = () => (w ? setLive(item, { wear: 0 }, "item-repair", { broken: false, ...full }) : gateway.update(item, { flags: { [moduleId]: { broken: false, ...full } } }, { context: { action: "item-repair" } }));
    return paid(item.actor, free ? { pay: "none" } : w.rule, write);
  }

  // ── Upgrades and sockets ──────────────────────────────────────────────────────────────────────────────────────
  async function upgrade(item) {
    const base = rulesOf(item);
    const next = nextUpgrade(base, liveOf(item));
    if (!next) return { ok: false, reason: "top-level" };
    if (flagsOf(item).broken === true) return { ok: false, reason: "broken" };
    const out = tryUpgrade(base, liveOf(item), random() * 100);
    const res = await paid(item.actor, next.rule, () => setLive(item, { up: out.up }, "item-upgrade", out.broken ? { broken: true } : null));
    if (!res.ok) return res;
    say(item.actor, out.ok ? "upgraded" : out.broken ? "upgradeBroke" : out.up < next.level ? "upgradeDown" : "upgradeFailed", { item: item.name, n: out.up });
    return { ok: true, won: out.ok };
  }
  const gemsFor = (actor) => items(actor).filter((i) => !worn(i) && quantityOf(i) > 0 && itemPlus(rulesOf(i), "gem"));
  const freeHoles = (item) => { const s = itemPlus(rulesOf(item), "sockets"); return s ? Math.max(0, s.n - liveOf(item).gems.length) : 0; };
  async function socket(item, gem) {
    if (!freeHoles(item) || !gem || gem.id === item.id || !itemPlus(rulesOf(gem), "gem")) return { ok: false, reason: "no-hole" };
    const out = await inventory.takeOut(item.actor, gem.id, 1);
    if (!out.ok) return out;
    const res = await setLive(item, { gems: [...liveOf(item).gems, out.data] }, "item-socket");
    if (res.ok && !res.cancelled) return { ok: true };
    await out.restore?.();
    return { ok: false, reason: "write-failed" };
  }
  async function unsocket(item, index) {
    const gems = liveOf(item).gems;
    const data = gems[index];
    if (!data) return { ok: false, reason: "missing" };
    // Out of the item first, so a failure can never leave two of the gem.
    const res = await setLive(item, { gems: gems.filter((_, i) => i !== index) }, "item-unsocket");
    if (!res.ok || res.cancelled) return { ok: false, reason: "write-failed" };
    const got = await inventory.receive(item.actor, data).catch((e) => { logger.error("gem could not come back", e); return { ok: false, reason: "write-failed" }; });
    if (!got.ok) await setLive(item, { gems }, "item-unsocket-undo");
    return got;
  }

  // ── Bound, cursed, unidentified ───────────────────────────────────────────────────────────────────────────────
  const holds = (item) => { const base = rulesOf(item); return hasPlus(base) ? holdsOn(base, flagsOf(item), { character: item.actor?.type === "character", worn: worn(item) }) : null; };
  const cursed = (item) => { const base = rulesOf(item); return hasPlus(base) && worn(item) && isCursed(base, flagsOf(item)); };
  async function onEquipped(item) {
    if (itemPlus(rulesOf(item), "bound")?.when === "equip" && !liveOf(item).bound) await setLive(item, { bound: true }, "item-bound");
  }
  const lift = async (item) => { await setLive(item, { lifted: true }, "item-curse-lifted"); say(item.actor, "lifted", { item: item.name }); return { ok: true }; };
  const unbind = async (item) => { await setLive(item, { unbound: true }, "item-unbound"); return { ok: true }; };
  async function identify(item) {
    const real = flagsOf(item).masked;
    if (typeof real !== "string") return { ok: false, reason: "known" };
    const was = item.name;
    const res = await gateway.update(item, { name: real, flags: { [moduleId]: { masked: null, live: { ...(flagsOf(item).live ?? {}), identified: true } } } }, { context: { action: "item-identify" } });
    if (!res.ok || res.cancelled) return { ok: false, reason: "write-failed" };
    say(item.actor, "identified", { item: was, name: real });
    return { ok: true };
  }
  /** What this used item cures or identifies on an actor. → how many */
  async function useOn(actor, used) {
    let n = 0;
    for (const i of items(actor)) {
      const base = rulesOf(i);
      if (!hasPlus(base)) continue;
      const c = itemPlus(base, "cursed");
      if (c?.by === "item" && isCopy(used, c.item) && isCursed(base, flagsOf(i))) { await lift(i); n += 1; }
      const u = itemPlus(base, "unidentified");
      if (u?.how === "item" && isCopy(used, u.item) && isMasked(flagsOf(i))) { await identify(i); n += 1; }
    }
    return n;
  }
  /** Would using this item do something there? (No request to the GM otherwise.) */
  const curesOn = (actor, used) => items(actor).some((i) => { const b = rulesOf(i); if (!hasPlus(b)) return false; const c = itemPlus(b, "cursed"), u = itemPlus(b, "unidentified"); return (c?.by === "item" && isCopy(used, c.item) && isCursed(b, flagsOf(i))) || (u?.how === "item" && isCopy(used, u.item) && isMasked(flagsOf(i))); });

  // ── Ammo ──────────────────────────────────────────────────────────────────────────────────────────────────────
  const stacksOf = (actor, uuid) => items(actor).filter((i) => isCopy(i, uuid) && quantityOf(i) > 0);
  function ammoGate(item, base) {
    const a = itemPlus(base, "ammo");
    if (!a || !item.actor) return null;
    const have = stacksOf(item.actor, a.item).reduce((n, i) => n + quantityOf(i), 0);
    return have >= a.n ? null : { ok: false, reason: "no-ammo", name: a.item, n: a.n };
  }
  async function spendAmmo(item, base) {
    const a = itemPlus(base, "ammo");
    if (!a || !item.actor) return;
    const back = ammoBack(a.n, a.back, random);
    const fight = fightOf(item.actor);
    // Outside a fight it is picked up at once: only what is lost leaves.
    let left = fight ? a.n : a.n - back;
    let kept = null;
    for (const s of stacksOf(item.actor, a.item)) {
      if (left <= 0) break;
      const k = Math.min(left, quantityOf(s));
      kept ??= { ...s.toObject(), _id: undefined };
      const res = await inventory.consume(item.actor, s.id, k);
      if (!res.ok) break;
      left -= k;
    }
    if (!fight || !back || !kept) return;
    await gateway.updateFlag(item.actor, "ammoSpent", (cur) => {
      const list = cur?.fight === fight.id ? { ...cur.list } : {};
      const key = a.item.replaceAll(".", "-");
      list[key] = { n: (list[key]?.n ?? 0) + back, data: list[key]?.data ?? kept, uuid: a.item };
      return { fight: fight.id, list };
    }, { context: { action: "ammo" } });
  }
  /** The fight is over: what can be picked up comes back (active GM). */
  async function gather(actor, fightId) {
    const spent = actor?._source?.flags?.[moduleId]?.ammoSpent;
    if (!spent || spent.fight !== fightId) return;
    await gateway.updateFlag(actor, "ammoSpent", () => undefined, { context: { action: "ammo-back" } });
    for (const e of Object.values(spent.list ?? {})) {
      const stack = stacksOf(actor, e.uuid)[0];
      if (stack) await gateway.update(stack, { system: { quantity: quantityOf(stack) + e.n } }, { context: { action: "ammo-back" } });
      else await inventory.receive(actor, { ...e.data, system: { ...e.data.system, quantity: e.n } });
      say(actor, "ammoBack", { name: actor.name, n: e.n, item: stack?.name ?? e.data.name });
    }
  }

  /** After a use: wear, ammo, "using it reveals it". */
  async function used(item, { act = null } = {}) {
    const base = rulesOf(item);
    // A channel's next turn is the same use going on.
    if (!hasPlus(base) || act?.kind === "repeat") return;
    const was = masteryOf(base, liveOf(item));
    if (was?.next) {
      await setLive(item, { xp: liveOf(item).xp + 1 }, "skill-mastery");
      const is = masteryOf(base, liveOf(item));
      if (is.level > was.level) say(item.actor, "mastered", { name: item.actor?.name ?? "", item: item.name, n: is.level });
    }
    await spendAmmo(item, base);
    await wear(item, "use");
    if (itemPlus(base, "unidentified")?.how === "use" && isMasked(flagsOf(item))) await identify(item);
  }
  return { rules, rulesOf, sourcesOf: templateOf, liveOf, flagsOf, wornList, source, wear, wasHit, repair, upgrade, gemsFor, freeHoles, socket, unsocket, holds, cursed, onEquipped, lift, unbind, identify, useOn, curesOn, ammoGate, gather, used, isCopy, setLive };
}
