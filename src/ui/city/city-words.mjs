import { esc } from "../../core/html.mjs";
import { currencyOf } from "../../core/economy/economy.mjs";
import { factsOf } from "../../core/city/parts.mjs";
import { cleanRarity } from "../../core/rarity.mjs";
import { MODULE_ID } from "../../data/module.mjs";
import { coin } from "../base/kit.mjs";
import { formulaWords } from "../base/formula-context.mjs";
import { richHtml } from "../base/text-tools.mjs";

/**
 * How a city says things: names, amounts, periods and what a group does. One set of words for the window, the
 * hover cards and the map. o: { env, city, econ, skills: [{ id, name }] }
 */
export const fmt = (n) => (Number.isFinite(n) ? n.toLocaleString("en-US", { maximumFractionDigits: 2 }).replace("-", "−") : "0");
export const rarityOf = (env, thing) => cleanRarity(env.foundry.utils.fromUuidSync?.(thing.uuid)?.flags?.[MODULE_ID]?.item?.rarity, "common");
export const rarityStyle = (r) => `--r:var(--bxf-rarity-${esc(r)});--rn:var(--bxf-rarity-${esc(r)}-name)`;

/** The NPC proficiencies as names a formula can use. */
export const workNames = (skills) => skills.map((s) => ({ ref: `w:${s.id}`, kind: "w", id: s.id, field: null, label: s.name, long: s.name }));

export function cityWords({ env, city, econ, skills }) {
  const L = (k) => env.game.i18n.localize(`BUXA.City.${k}`);
  const F = (k, d) => env.game.i18n.format(`BUXA.City.${k}`, d);
  const pic = (src) => (src ? `<img src="${esc(src)}" alt="" loading="lazy">` : "<i class=\"bxf-city__nopic\"></i>");
  /** A thing as it is now: renamed or repainted in the world, it shows here too. */
  const now = (t) => {
    if (t.kind === "coin") { const c = currencyOf(econ, t.coin); return { name: c?.name ?? L("GoneCoin"), pic: c ? coin(c) : "" }; }
    const d = env.foundry.utils.fromUuidSync?.(t.uuid);
    return { name: d?.name ?? t.name, pic: pic(d?.img ?? t.img) };
  };
  const amount = (t, n, { sign = false, tone = "" } = {}) => { const x = now(t); return `<span class="bxf-city__amt${tone ? ` is-${tone}` : ""}"${t.kind === "item" ? ` data-thing="${esc(t.uuid)}"` : ""}>${x.pic}<b>${sign && n > 0 ? "+" : ""}${fmt(n)}</b> ${esc(x.name)}</span>`; };
  const lines = (list, o) => `<span class="bxf-city__amts">${list.map((l) => amount(l, l.n, o)).join("")}</span>`;
  const options = (list, o) => list.filter((x) => x.lines.length).map((x) => lines(x.lines, o)).join(`<em class="bxf-city__or">${esc(L("Or"))}</em>`);
  const period = (n) => (n === 1 ? L("ADay") : n === 7 ? L("AWeek") : n === 30 ? L("AMonth") : F("EveryN", { n }));
  const span = (n) => (n === 1 ? L("OneDay") : F("NDays", { n: fmt(n) }));

  const nameIn = (list, id) => list.find((x) => x.id === id)?.name || L("Gone");
  const groupName = (id) => { const g = city.groups.find((x) => x.id === id); return g ? g.name || nameIn(city.kinds, g.kind) : L("Gone"); };
  const need = (n) => (n.type === "skill" ? F("Need.skill", { skill: nameIn(skills, n.skill), n: n.level }) : n.type === "kind" ? (n.n > 1 ? F("Need.kinds", { kind: nameIn(city.kinds, n.kind), n: n.n }) : nameIn(city.kinds, n.kind)) : n.name);
  const h = {
    person: (text) => { try { return formulaWords(text, workNames(skills)) || text; } catch { return text; } },
    skill: (id) => nameIn(skills, id), kind: (id) => nameIn(city.kinds, id), group: groupName, rule: (id) => city.rules.find((r) => r.id === id)?.name ?? "", thing: (t) => (t ? now(t).name : ""),
    needs(list) {
      const who = list.filter((n) => n.type === "actor");
      return [...list.filter((n) => n.type !== "actor").map(need), ...(who.length ? [who.map(need).join(` ${L("Or")} `)] : [])].join(", ");
    }
  };
  /** What a group or a type does, one line each. */
  function facts(parts, { only = null } = {}) {
    return factsOf(parts, h).filter((f) => !only || only(f)).map((f) => {
      const d = Object.fromEntries(Object.entries(f.d ?? {}).map(([k, v]) => [k, esc(v)]));
      const more = (f.more ?? []).map((x) => F(`Fact.${x.k}`, Object.fromEntries(Object.entries(x.d).map(([k, v]) => [k, esc(v)])))).join(". ");
      const body = f.into ? `${lines(f.lines)}<em class="bxf-city__or">${esc(L("Becomes"))}</em>${lines(f.into)}` : f.options ? options(f.options) : "";
      return `<li class="bxf-city__fact${f.tone ? ` is-${f.tone}` : ""}"><span>${F(`Fact.${f.k}`, d)}${f.every && !body ? ` ${esc(period(f.every))}` : ""}</span>${body}${f.every && body ? ` <span>${esc(period(f.every))}</span>` : ""}${more ? `<small>${more}</small>` : ""}</li>`;
    }).join("");
  }
  const rich = (text) => (text ? `<div class="bxf-rich">${richHtml(text)}</div>` : "");
  return { L, F, esc, fmt, pic, now, amount, lines, options, period, span, h, need, facts, rich };
}
