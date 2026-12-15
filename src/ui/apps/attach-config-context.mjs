import { ATTACH_LIMIT, ATTACH_TARGET, ATTACH_WHEN } from "../../core/effects/attach.mjs";
import { rarityColorVar } from "../../core/rarity.mjs";
import { shortLine } from "./effects-context.mjs";
import { groupsOf } from "../../core/items/groups.mjs";
import { scopeView } from "./group-scope.mjs";

/**
 * Configure → Effects (M5-6; design m5/AttachEffects board 12; effects R3, R19). Pure.
 * draft: item rules draft · effects: every effect in the world [{ uuid, name, img, rarity, effect }]
 */
export function buildAttachView({ draft, effects, search = "", localize: L, format: F }) {
  const attached = Array.isArray(draft.attached) ? draft.attached : [];
  const byUuid = new Map(effects.map((e) => [e.uuid, e]));
  const groups = groupsOf(draft);
  // 2026-12-12: "only on a win" makes sense once a dice group tests against a number or the target.
  const canWin = groups.some((g) => g.against?.kind && g.against.kind !== "none");
  const rows = attached.map((a, i) => {
    const e = byUuid.get(a.uuid);
    if (!e) return { id: a.id, missing: true };
    const onUse = a.when === "use";
    return {
      id: a.id, uuid: a.uuid, path: `attached.${i}`, name: e.name, img: e.img, color: rarityColorVar(e.rarity), line: shortLine(e.effect, { L, F }),
      when: ATTACH_WHEN.map((v) => ({ value: v, label: L(`BUXA.Att.When.${v}`), on: a.when === v })),
      onUse, hasTarget: onUse || a.when === "trigger", worn: a.when === "equipped", shown: a.when === "show", fromDice: a.when === "trigger",
      target: ATTACH_TARGET.map((v) => ({ value: v, label: L(`BUXA.Att.Target.${v}`), on: a.target === v })),
      chance: a.chance ?? 100, canWin: onUse && canWin, win: a.win === true,
      scope: onUse ? scopeView(draft, a, `attached.${i}`, L) : null
    };
  });
  const who = (a) => L(`BUXA.Att.Who.${a.target}`);
  const gname = (id) => groups.find((g) => g.id === id)?.name ?? "?";
  // What the summary adds after the target: "40 % · on a win · Strike only".
  const extra = (a) => [a.chance < 100 ? `${a.chance} %` : "", a.win ? L("BUXA.Att.OnWin") : "", a.groups?.length ? F("BUXA.Scope.Only", { names: a.groups.map(gname).join(", ") }) : ""].filter(Boolean).join(" · ");
  const say = (when) => attached.filter((a) => a.when === when && byUuid.has(a.uuid))
    .map((a) => ({ name: byUuid.get(a.uuid).name, color: rarityColorVar(byUuid.get(a.uuid).rarity), who: when === "equipped" ? L("BUXA.Att.Who.wearer") : who(a), extra: when === "use" ? extra(a) : "" }));
  const q = search.trim().toLowerCase();
  const taken = new Set(attached.map((a) => a.uuid));
  return {
    rows,
    count: attached.length,
    countText: F("BUXA.Att.Count", { n: attached.length, max: ATTACH_LIMIT }),
    full: attached.length >= ATTACH_LIMIT,
    used: say("use"),
    equipped: say("equipped"),
    fromDice: say("trigger"),
    nothing: !attached.some((a) => byUuid.has(a.uuid)),
    needsTarget: attached.some((a) => a.when === "use" && a.target === "targeted" && byUuid.has(a.uuid)),
    // The picker opened by "+ Attach effect": every effect not attached yet, filtered by the search.
    choices: effects.filter((e) => !taken.has(e.uuid) && (!q || e.name.toLowerCase().includes(q)))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((e) => ({ uuid: e.uuid, name: e.name, img: e.img, color: rarityColorVar(e.rarity), line: shortLine(e.effect, { L, F }) })),
    noEffects: !effects.length
  };
}
