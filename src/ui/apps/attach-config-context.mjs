import { ATTACH_LIMIT, ATTACH_TARGET, ATTACH_WHEN } from "../../core/effects/attach.mjs";
import { rarityColorVar } from "../../core/rarity.mjs";
import { shortLine } from "./effects-context.mjs";

/**
 * Configure → Effects (M5-6; design m5/AttachEffects board 12; effects R3, R19). Pure.
 * draft: item rules draft · effects: every effect in the world [{ uuid, name, img, rarity, effect }]
 */
export function buildAttachView({ draft, effects, search = "", localize: L, format: F }) {
  const attached = Array.isArray(draft.attached) ? draft.attached : [];
  const byUuid = new Map(effects.map((e) => [e.uuid, e]));
  const rows = attached.map((a) => {
    const e = byUuid.get(a.uuid);
    if (!e) return { id: a.id, missing: true };
    return {
      id: a.id, uuid: a.uuid, name: e.name, img: e.img, color: rarityColorVar(e.rarity), line: shortLine(e.effect, { L, F }),
      when: ATTACH_WHEN.map((v) => ({ value: v, label: L(`BUXA.Att.When.${v}`), on: a.when === v })),
      onUse: a.when === "use",
      target: ATTACH_TARGET.map((v) => ({ value: v, label: L(`BUXA.Att.Target.${v}`), on: a.target === v }))
    };
  });
  const who = (a) => L(`BUXA.Att.Who.${a.target}`);
  const say = (when) => attached.filter((a) => a.when === when && byUuid.has(a.uuid))
    .map((a) => ({ name: byUuid.get(a.uuid).name, color: rarityColorVar(byUuid.get(a.uuid).rarity), who: when === "use" ? who(a) : L("BUXA.Att.Who.wearer") }));
  const q = search.trim().toLowerCase();
  const taken = new Set(attached.map((a) => a.uuid));
  return {
    rows,
    count: attached.length,
    countText: F("BUXA.Att.Count", { n: attached.length, max: ATTACH_LIMIT }),
    full: attached.length >= ATTACH_LIMIT,
    used: say("use"),
    equipped: say("equipped"),
    nothing: !attached.some((a) => byUuid.has(a.uuid)),
    needsTarget: attached.some((a) => a.when === "use" && a.target === "targeted" && byUuid.has(a.uuid)),
    // The picker opened by "+ Attach effect": every effect not attached yet, filtered by the search.
    choices: effects.filter((e) => !taken.has(e.uuid) && (!q || e.name.toLowerCase().includes(q)))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((e) => ({ uuid: e.uuid, name: e.name, img: e.img, color: rarityColorVar(e.rarity), line: shortLine(e.effect, { L, F }) })),
    noEffects: !effects.length
  };
}
