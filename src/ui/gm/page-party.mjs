import { esc } from "../../core/html.mjs";
import { timeState } from "../../core/effects/display.mjs";
import { btn, cross, step } from "../base/kit.mjs";
import { openPicker } from "../base/doc-picker.mjs";

/**
 * GM drawer, Party (board 122 A): who it is for (portraits, or the tokens selected on the map), what to give them, rests,
 * and the effects on them now. Every amount stays as typed, so giving the same again is one click.
 * deps: { env, L, F, actions (gm-actions), state(actor) (progression) | null, effectRuntime }
 */
const EFFECTS = ["createActiveEffect", "updateActiveEffect", "deleteActiveEffect"];

export function createPartyPage({ env, L, F, actions, state, effectRuntime }) {
  const chosen = new Set(); // actor uuids picked by portrait
  const amount = { attribute: 1, proficiency: 1, money: 10, attr: 1, power: 1 };
  let cur = null;
  let attr = null;
  let busy = false;
  const onMap = () => actions.selection();
  const party = () => [...(env.game.actors ?? [])].filter((a) => a.type === "character" && a.hasPlayerOwner).sort((a, b) => a.name.localeCompare(b.name));
  /** Everyone shown: the players' characters, then any other selected token's actor. */
  const everyone = () => { const all = party(); for (const a of onMap()) if (!all.some((x) => x.uuid === a.uuid)) all.push(a); return all; };
  function targets() {
    const sel = new Set(onMap().map((a) => a.uuid));
    return everyone().filter((a) => chosen.has(a.uuid) || sel.has(a.uuid));
  }

  function give(row, label, more = "") {
    const n = amount[row];
    return `<div class="bxf-gmd__line" data-key="g-${row}">${label}${step(row, n, { min: -99999, max: 99999, label: L("BUXA.Gm.Amount") })}${btn(row, L(n < 0 ? "BUXA.Gmd.Party.Take" : "BUXA.Gmd.Party.Give"), { disabled: !n || busy })}${more}</div>`;
  }
  const choose = (name, label, items, value) => (items.length > 1
    ? `<select class="bxf-k-in" data-text="${name}" aria-label="${esc(label)}">${items.map(([v, text]) => `<option value="${esc(v)}"${v === value ? " selected" : ""}>${esc(text)}</option>`).join("")}</select>`
    : `<span>${esc(items[0][1])}</span>`);

  /** The effects on the picked characters, the same one once, with who has it. */
  function effects(who) {
    const all = new Map();
    for (const a of who) {
      for (const { instance: i } of effectRuntime?.list(a) ?? []) {
        const key = i.template ?? i.name;
        const e = all.get(key) ?? { key, name: i.name, img: i.img, bad: i.effect?.nature === "harmful", on: [] };
        const time = timeState(i);
        const left = time.kind === "last" || time.kind === "turns" ? (time.n <= 1 ? L("BUXA.Gmd.Party.LastTurn") : F("BUXA.Gmd.Party.Turns", { n: time.n })) : "";
        e.on.push([who.length > 1 ? a.name : "", i.stacks > 1 ? `×${i.stacks}` : "", left].filter(Boolean).join(" "));
        all.set(key, e);
      }
    }
    return [...all.values()];
  }

  function html() {
    const all = everyone();
    if (!all.length) return `<p class="bxf-gmd__none">${esc(L("BUXA.Gmd.Party.None"))}</p>`;
    const who = targets();
    const on = new Set(who.map((a) => a.uuid));
    const o = actions.offers();
    if (!o.currencies.some((c) => c.id === cur)) cur = o.currencies[0]?.id ?? null;
    if (!o.attributes.some(([id]) => id === attr)) attr = o.attributes[0]?.[0] ?? null;
    const one = who.length === 1 ? state?.(who[0]) ?? null : null;
    const label = (t) => `<span>${esc(t)}</span>`;
    const faces = all.map((a) => `<button type="button" class="bxf-gmd__face" data-key="${esc(a.uuid)}" data-id="${esc(a.uuid)}" data-act="face" aria-pressed="${on.has(a.uuid)}"><img src="${esc(a.img || "icons/svg/mystery-man.svg")}" alt=""><span>${esc(a.name)}</span></button>`).join("");
    const head = `<div class="bxf-gmd__pad" data-key="who"><div class="bxf-gmd__line"><h4>${esc(who.length ? (who.length === 1 ? who[0].name : F("BUXA.Gmd.Party.Picked", { n: who.length })) : L("BUXA.Gmd.Party.Pick"))}</h4><small>${esc(who.length ? "" : L("BUXA.Gmd.Party.PickHint"))}</small></div><div class="bxf-gmd__faces">${faces}</div></div>`;
    const level = o.level === "level" ? `<div class="bxf-gmd__line" data-key="g-level">${label(L("BUXA.Gmd.Party.Level"))}${one ? `<b class="bxf-gmd__now" data-roll>${one.level}</b>` : ""}${btn("levelDown", "−1", { disabled: busy })}${btn("levelUp", "+1", { disabled: busy })}</div>`
      : o.level === "power" ? `<div class="bxf-gmd__line" data-key="g-power">${label(o.power)}${one ? `<b class="bxf-gmd__now" data-roll>${one.power?.value ?? 0}</b>` : ""}${btn("powerDown", "−1", { disabled: busy })}${btn("powerUp", "+1", { disabled: busy })}</div>${`<div class="bxf-gmd__line" data-key="g-pset">${label(F("BUXA.Gmd.Party.SetTo", { name: o.power }))}${step("power", amount.power, { max: 99999, label: o.power })}${btn("powerSet", L("BUXA.Gmd.Party.Set"), { disabled: busy })}</div>`}` : "";
    const fx = effects(who);
    const body = `<section class="bxf-gmd__part" data-key="give"><h4>${esc(L("BUXA.Gmd.Party.GiveTitle"))}</h4>${o.pools.map(([id, text]) => give(id, label(text))).join("")}
${cur ? give("money", choose("cur", L("BUXA.Gm.Currency"), o.currencies.map((c) => [c.id, c.name]), cur)) : ""}
${attr ? give("attr", choose("attrId", L("BUXA.Gm.Attribute"), o.attributes, attr), btn("attrSet", L("BUXA.Gmd.Party.Set"), { disabled: busy })) : ""}${level}</section>
<section class="bxf-gmd__part" data-key="recover"><h4>${esc(L("BUXA.Gmd.Party.Recover"))}</h4><div class="bxf-gmd__thirds">${["refill", "shortRest", "longRest"].map((k) => btn(k, L(`BUXA.Gmd.Party.${k}`), { disabled: busy })).join("")}</div></section>
<section class="bxf-gmd__part" data-key="fx"><div class="bxf-gmd__line is-head"><h4>${esc(L("BUXA.Gmd.Party.Effects"))}</h4>${btn("applyFx", L("BUXA.Gmd.Party.AddFx"), { disabled: busy })}</div>
${fx.map((e) => `<div class="bxf-gmd__row is-still" data-key="fx-${esc(e.key)}" data-id="${esc(e.key)}"><img src="${esc(e.img || "icons/svg/aura.svg")}" alt=""><b${e.bad ? ' class="is-bad"' : ""}>${esc(e.name)}</b><small>${esc(e.on.filter(Boolean).join(", "))}</small>${cross("endFx", F("BUXA.Gmd.Party.EndFx", { name: e.name }))}</div>`).join("") || `<p class="bxf-gmd__none" data-key="nofx">${esc(L("BUXA.Gmd.Party.NoFx"))}</p>`}
${fx.some((e) => e.bad) ? `<div class="bxf-gmd__btns" data-key="clear"><span></span>${btn("clearFx", L("BUXA.Gmd.Party.ClearFx"), { kind: "is-danger", disabled: busy })}</div>` : ""}</section>`;
    return `${head}<div class="bxf-gmd__list is-pad${who.length ? "" : " is-idle"}" data-key="body"${who.length ? "" : " inert"}>${body}</div>`;
  }

  function face(uuid) {
    if (!targets().some((a) => a.uuid === uuid)) { chosen.add(uuid); return; }
    chosen.delete(uuid);
    for (const t of [...(env.canvas?.tokens?.controlled ?? [])]) if (t.actor?.uuid === uuid) t.release();
  }

  async function on({ kind, name, value, id }) {
    if (kind === "num") { if (value !== null) amount[name] = value; return true; }
    if (kind === "text") { if (name === "cur") cur = value; else attr = value; return true; }
    if (name === "face") { face(id); return true; }
    const actors = targets();
    // One action at a time: a double click never gives twice.
    if (busy || !actors.length) return false;
    let picks = null;
    if (name === "applyFx") { picks = await openPicker({ tab: "effects", multi: true }); if (!picks?.length) return false; }
    busy = true;
    drawer?.refresh();
    try {
      if (name === "attribute" || name === "proficiency") await actions.act("award", { actors, pool: name, amount: amount[name] });
      else if (name === "money") await actions.act("money", { actors, cur, amount: amount.money });
      else if (name === "attr" || name === "attrSet") await actions.act("attr", { actors, attr, mode: name === "attr" ? "give" : "set", amount: amount.attr });
      else if (name === "powerSet") await actions.act("powerSet", { actors, amount: amount.power });
      else if (picks) for (const p of picks) await actions.act("applyFx", { actors, uuid: p.uuid });
      else if (name === "endFx") { for (const a of actors) for (const { id: fx, instance: i } of effectRuntime.list(a)) if ((i.template ?? i.name) === id) await effectRuntime.remove(a, fx, { reason: "gm", force: true }); } else await actions.act(name, { actors });
    } finally { busy = false; }
    return true;
  }

  let drawer = null;
  const mine = (doc) => { const a = doc?.documentName === "Actor" ? doc : doc?.parent?.documentName === "Actor" ? doc.parent : doc?.parent?.parent; return targets().some((x) => x.uuid === a?.uuid); };
  return {
    id: "party", html, on,
    setDrawer: (d) => { drawer = d; },
    find: () => everyone().map((a) => ({ key: a.uuid, label: a.name, img: a.img })),
    go(uuid) { chosen.clear(); chosen.add(uuid); },
    hooks: [["controlToken", () => {}], ["createActor", () => {}], ["deleteActor", (a) => { chosen.delete(a.uuid); }], ["updateActor", mine], ...EFFECTS.map((h) => [h, mine])]
  };
}
