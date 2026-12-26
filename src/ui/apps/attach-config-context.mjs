import { ATTACH_LIMIT, ATTACH_TARGET } from "../../core/effects/attach.mjs";
import { itemWays, covered, DICE_ON } from "../../core/effects/item-ways.mjs";
import { isStack } from "../../core/effects/stacks.mjs";
import { rarityColorVar } from "../../core/rarity.mjs";
import { shortLine } from "./effects-context.mjs";
import { groupsOf } from "../../core/items/groups.mjs";
import { scopeView } from "./group-scope.mjs";

/**
 * Configure → Effects (owner pick board 128, 2026-12-23): each effect of the item once, as a card, with every way the
 * item gives it as one line under it (core/effects/item-ways). Pure.
 * draft: item rules draft · effects: every effect in the world [{ uuid, name, img, rarity, effect }] · taken: uuids the
 * picker leaves out (default: every effect the item has) · skill: the item is a skill · errors: { path: message }
 * → { cards, count, full, choices, noEffects }
 */
export function buildAttachView({ draft, effects, search = "", taken = null, skill = false, errors = {}, localize: L, format: F }) {
  const byUuid = new Map(effects.map((e) => [e.uuid, e]));
  const groups = groupsOf(draft);
  // 2026-12-12: "on a win" makes sense once a dice group tests against a number or the target.
  const wins = (g) => Boolean(g?.against?.kind && g.against.kind !== "none");
  const canWin = groups.some(wins);
  const on = (values, cur) => values.map((v) => ({ value: v, label: L(`BUXA.Att.On.${v}`), selected: v === cur }));
  const num = (path, value, min, max) => ({ path, value, min, max, err: errors[path] ?? "" });
  const own = L(`BUXA.Att.Way.${skill ? "self" : "wearer"}`);

  const line = (w, ways) => {
    if (w.kind === "dice") {
      const g = groups[w.gi];
      const p = `groups.${w.gi}`;
      const row = { id: w.id, group: g?.name || L("BUXA.Grp.Untitled"), on: on(DICE_ON.filter((v) => v === w.on || wins(g) || (v !== "wins" && v !== "loses")), w.on) };
      if (w.on === "always") return { ...row, count: num(`${p}.apply.count`, g.apply.count ?? 1, 1, 20) };
      const t = g.triggers[w.ti];
      const a = draft.attached.find((x) => x.id === w.att);
      return { ...row, chance: num(`${p}.triggers.${w.ti}.do.${w.k}.chance`, w.chance, 1, 100),
        from: w.on === "range" || w.on === "exact" ? num(`${p}.triggers.${w.ti}.from`, t.from, -99999, 99999) : null,
        to: w.on === "range" ? num(`${p}.triggers.${w.ti}.to`, t.to, -99999, 99999) : null,
        // A group with its own Apply points at the tokens once: the trigger lands on the same ones, or on the user.
        who: g.apply ? [["self", w.self], ["same", !w.self]].map(([value, is]) => ({ value, label: L(`BUXA.Att.Target.${value}`), on: is === true })) : targets(w.self ? "self" : a.when === "show" ? "targeted" : a.target) };
    }
    if (w.kind === "stack") {
      const r = draft.stacks[w.i];
      const p = `stacks.${w.i}`;
      return { id: w.id, when: on(canWin || r.on === "win" ? ["use", "hit", "win"] : ["use", "hit"], r.on), n: num(`${p}.n`, r.n, 1, 9999), chance: num(`${p}.chance`, r.chance ?? 100, 1, 100),
        seg: ["user", "target"].map((v) => ({ path: `${p}.who`, value: v, label: L(`BUXA.Att.Target.${v === "user" ? "self" : "target"}`), on: r.who === v })), scope: scopeView(draft, r, p, L) };
    }
    if (w.kind === "thing") return { id: w.id, when: on(["equipped", "passive"], draft.things[w.i].activation), note: own };
    const a = draft.attached[w.i];
    const cur = w.kind === "use" ? (a.win ? "win" : "use") : w.kind === "worn" ? "equipped" : "show";
    const has = (k) => ways.some((x) => x !== w && x.kind === k);
    const when = on(["use", "win", "equipped", "show"].filter((v) => v === cur || !((v === "win" && !canWin) || ((v === "use" || v === "win") && has("use") && w.kind !== "use") || (v === "equipped" && has("worn")) || (v === "show" && ways.length > 1))), cur);
    if (w.kind === "worn") return { id: w.id, when, note: own };
    if (w.kind === "show") return { id: w.id, when };
    const p = `attached.${w.i}`;
    return { id: w.id, when, who: targets(a.target), chance: num(`${p}.chance`, a.chance ?? 100, 1, 100), scope: scopeView(draft, a, p, L) };
  };
  const targets = (cur) => ATTACH_TARGET.map((v) => ({ value: v, label: L(`BUXA.Att.Target.${v}`), on: v === cur }));

  const list = itemWays(draft);
  const cards = list.map(({ uuid, ways }) => {
    const e = byUuid.get(uuid);
    if (!e) return { uuid, missing: true };
    const has = (k) => ways.some((w) => w.kind === k);
    return {
      uuid, name: e.name, img: e.img, color: rarityColorVar(e.rarity), line: shortLine(e.effect, { L, F }), ways: ways.map((w) => line(w, ways)),
      // What "+ Another way" offers for this effect.
      more: [
        ...groups.map((g, gi) => ({ kind: "dice", gi, label: g.name || L("BUXA.Grp.Untitled"), sub: L("BUXA.Att.Dice") })),
        ...(has("use") || draft.attached?.some((a) => a.uuid === uuid && covered(draft, a.id)) ? [] : [{ kind: "use", label: L("BUXA.Att.On.use") }]),
        ...(has("worn") ? [] : [{ kind: "equipped", label: L("BUXA.Att.On.equipped") }]),
        ...(skill || has("thing") ? [] : [{ kind: "carried", label: L("BUXA.Att.On.passive") }]),
        ...(isStack(e.effect) ? [{ kind: "stack", label: L("BUXA.Att.Several") }] : [])
      ]
    };
  });
  const q = search.trim().toLowerCase();
  const out = new Set(taken ?? list.map((c) => c.uuid));
  return {
    cards, count: cards.length, full: (draft.attached ?? []).length >= ATTACH_LIMIT,
    // The picker opened by "+ Add an effect": every effect the item does not have yet, filtered by the search.
    choices: effects.filter((e) => !out.has(e.uuid) && (!q || e.name.toLowerCase().includes(q)))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((e) => ({ uuid: e.uuid, name: e.name, img: e.img, color: rarityColorVar(e.rarity), line: shortLine(e.effect, { L, F }) })),
    noEffects: !effects.length
  };
}
