import { esc } from "../../core/html.mjs";
import { partsFor } from "../../core/city/parts.mjs";
import { sideOf } from "../../core/city/city.mjs";
import { btn, cross, flip, seg, step } from "../base/kit.mjs";

/**
 * The Configure page's controls, drawn from the fields themselves (core/city/fields): nothing here knows a part by name, so
 * a new part has its form the moment it is in the registry. Every control carries the path of its value:
 * data-set / data-flip / data-num / data-text = path · data-act: "thing", "line-add", "option-add", "row-add", "need-add", "path-del".
 */
const isOn = (when, v) => { if (!when) return true; const [k, of] = when.split(":"); return of ? of.split(",").includes(v[k]) : Boolean(v[k]); };
const row = (label, control, key, wide = false) => `<div class="bxf-city__f${wide ? " is-wide" : ""}" data-key="${key}"><span>${esc(label)}</span>${control}</div>`;
const select = (path, list, value, label, none = "") => `<select class="bxf-k-in" data-text="${path}" aria-label="${esc(label)}">${none ? `<option value=""${value ? "" : " selected"}>${esc(none)}</option>` : ""}${list.map(([v, t]) => `<option value="${esc(v)}"${v === value ? " selected" : ""}>${esc(t)}</option>`).join("")}</select>`;
export const textField = (path, value, label, holder = "") => `<input class="bxf-k-in" type="text" maxlength="80" data-text="${path}" value="${esc(value)}" placeholder="${esc(holder)}" aria-label="${esc(label)}">`;

export function formFor(m) {
  const { w, city } = m;
  const label = (k) => w.L(`Field.${k}`);
  const thing = (path, t, name) => { const x = t ? w.now(t) : null; return `<button type="button" class="bxf-city__thing${t ? "" : " is-none"}" data-act="thing" data-path="${path}" data-drop-thing="${path}">${x ? `${x.pic}<span>${esc(x.name)}</span>` : `<span>${esc(name)}</span>`}</button>`; };
  const lines = (path, list) => `<div class="bxf-city__lines" data-drop-line="${path}">${list.map((l) => `<div class="bxf-city__lrow" data-key="${l.id}">${step(`${path}/${l.id}/n`, l.n, { min: 0, max: 1e9, label: w.L("Amount"), more: " data-dec" })}${thing(`${path}/${l.id}`, l, w.L("PickItem"))}${cross("path-del", w.L("Remove"), ` data-path="${path}/${l.id}"`)}</div>`).join("")}${btn("line-add", w.L("AddItem"), { kind: "is-quiet", more: ` data-path="${path}"` })}${m.econ.currencies.length && m.econ.mode !== "items" ? btn("coin-add", w.L("AddCoins"), { kind: "is-quiet", more: ` data-path="${path}"` }) : ""}</div>`;

  function needs(f, path, list) {
    const one = (n) => {
      const at = `${path}/${n.id}`;
      const what = n.type === "skill" ? `${select(`${at}/skill`, m.skills.map((s) => [s.id, s.name]), n.skill, w.L("Proficiency"), w.L("PickOne"))}${step(`${at}/level`, n.level, { min: 0, max: 9999, label: w.L("Level") })}`
        : n.type === "kind" ? `${select(`${at}/kind`, city.kinds.map((k) => [k.id, k.name]), n.kind, w.L("Building"), w.L("PickOne"))}${step(`${at}/n`, n.n, { min: 1, max: 999, label: w.L("Amount") })}`
          : `<span class="bxf-city__who">${w.pic(n.img)}${esc(n.name)}</span>`;
      return `<div class="bxf-city__lrow" data-key="${n.id}">${what}${cross("path-del", w.L("Remove"), ` data-path="${at}"`)}</div>`;
    };
    return `<div class="bxf-city__lines">${list.map(one).join("")}${(f.only ?? ["skill", "actor", "kind"]).map((t) => btn("need-add", w.L(`NeedAdd.${t}`), { kind: "is-quiet", more: ` data-path="${path}" data-type="${t}"` })).join("")}</div>`;
  }

  const DRAW = {
    int: (f, v, p) => step(p, v, { min: f.min ?? 0, max: f.max, label: label(f.k) }),
    num: (f, v, p) => step(p, v, { min: f.min ?? 0, max: f.max, label: label(f.k), more: " data-dec" }),
    every: (f, v, p) => `<span class="bxf-city__every">${seg(p, [["1", w.L("Day")], ["7", w.L("Week")], ["30", w.L("Month")]], String(v), { label: label(f.k) })}${step(p, v, { min: 1, max: 3650, label: w.L("Days"), unit: w.L("Days") })}</span>`,
    pick: (f, v, p) => seg(p, f.of.map((o) => [o, w.L(`Pick.${f.k}.${o}`)]), v, { label: label(f.k) }),
    text: (f, v, p) => textField(p, v, label(f.k)),
    formula: (_f, v, p) => `<div class="bxf-fbox" data-fbox data-fpath="${p}" data-value="${esc(v)}" data-own data-key="fx"></div>`,
    group: (f, v, p) => select(p, sideOf(city, f.side).map((g) => [g.id, g.name || w.L("NoName")]), v, label(f.k), f.side === "store" ? w.L("FirstStore") : w.L("PickOne")),
    kind: (f, v, p) => select(p, city.kinds.map((k) => [k.id, k.name || w.L("NoName")]), v, label(f.k), w.L("Nothing")),
    skill: (f, v, p) => select(p, m.skills.map((s) => [s.id, s.name]), v, label(f.k), w.L("Nothing")),
    rules: (f, v, p) => (city.rules.length ? `<div class="bxf-city__ticks">${city.rules.map((r) => `<button type="button" class="bxf-city__tick" data-act="tick" data-path="${p}" data-id="${r.id}" aria-pressed="${v.includes(r.id)}">${esc(r.name || w.L("NoName"))}</button>`).join("")}</div>` : `<small>${esc(w.L("NoRulesYet"))}</small>`),
    thing: (_f, v, p) => thing(p, v, w.L("PickItem")),
    lines: (_f, v, p) => lines(p, v),
    options: (_f, v, p) => `<div class="bxf-city__options">${v.map((o, i) => `<div class="bxf-city__optbox" data-key="${o.id}"><header><b>${esc(i ? w.L("OrElse") : w.L("Pays"))}</b>${v.length > 1 ? cross("path-del", w.L("Remove"), ` data-path="${p}/${o.id}"`) : ""}</header>${lines(`${p}/${o.id}/lines`, o.lines)}</div>`).join("")}${btn("option-add", w.L(v.length ? "AddOption" : "AddPayment"), { kind: "is-quiet", more: ` data-path="${p}"` })}</div>`,
    needs: (f, v, p) => needs(f, p, v),
    rows: (f, v, p) => `<div class="bxf-city__rows">${v.map((r) => `<div class="bxf-city__rowbox" data-key="${r.id}">${cross("path-del", w.L("Remove"), ` data-path="${p}/${r.id}"`)}${fields(f.of, r, `${p}/${r.id}`)}</div>`).join("")}${btn("row-add", w.L("AddLine"), { kind: "is-quiet", more: ` data-path="${p}"` })}</div>`
  };
  const WIDE = new Set(["formula", "lines", "options", "needs", "rows", "rules"]);
  function fields(list, v, path) {
    return list.filter((f) => isOn(f.when, v)).map((f) => {
      const p = `${path}/${f.k}`;
      if (f.t === "flip") return `<div class="bxf-city__f" data-key="${f.k}">${flip(p, v[f.k], label(f.k))}</div>`;
      if (f.t === "rows") return `<div class="bxf-city__f is-bare" data-key="${f.k}">${DRAW.rows(f, v[f.k], p)}</div>`;
      return row(label(f.k), DRAW[f.t](f, v[f.k], p), f.k, WIDE.has(f.t));
    }).join("");
  }

  /** Name, picture, colour, words, who sees it. */
  function identity(where, e, from = null) {
    const at = `${where}/${e.id}`;
    return `<div class="bxf-city__ident" data-key="ident"><button type="button" class="bxf-city__img" data-act="image" data-path="${at}/img" aria-label="${esc(w.L("Picture"))}">${w.pic(e.img || from?.img)}</button><div>${row(w.L("Name"), textField(`${at}/name`, e.name, w.L("Name"), from?.name ?? ""), "name")}
${row(w.L("Color"), `<span class="bxf-city__color"><input type="color" data-text="${at}/color" value="${e.color || from?.color || "#c8a04a"}" aria-label="${esc(w.L("Color"))}">${e.color ? btn("no-color", w.L("Clear"), { kind: "is-quiet", more: ` data-path="${at}/color"` }) : ""}</span>`, "color")}</div></div>
<div class="bxf-city__f is-wide" data-key="text"><span>${esc(w.L("Description"))}</span><div data-own data-key="rich-${e.id}"><textarea class="bxf-k-in" data-rich rows="3" maxlength="4000" data-text="${at}/text" placeholder="${esc(from?.text ? w.L("AsType") : "")}" aria-label="${esc(w.L("Description"))}">${esc(e.text)}</textarea></div></div>`;
  }

  /** The parts of a group or a type, each a switch that opens its own settings. */
  function parts(where, e, side) {
    const type = where === "groups" ? city.kinds.find((k) => k.id === e.kind) : null;
    return partsFor(side, where === "kinds").map((p) => {
      const own = e.parts[p.id];
      const now = own ?? type?.parts[p.id];
      const on = now?.on === true;
      return `<section class="bxf-city__part${on ? " is-on" : ""}" data-key="part-${p.id}"><button type="button" class="bxf-k-flip" role="switch" aria-checked="${on}" data-act="part" data-in="${where}" data-id="${e.id}" data-part="${p.id}"><span><b>${esc(w.L(`Part.${p.id}.name`))}</b><small>${esc(w.L(`Part.${p.id}.say`))}</small></span><i aria-hidden="true"></i></button>
${type?.parts[p.id] ? `<p class="bxf-city__from">${esc(own ? w.F("OwnPart", { kind: type.name }) : w.F("FromType", { kind: type.name }))}${own ? btn("follow", w.L("FollowType"), { kind: "is-quiet", more: ` data-id="${e.id}" data-part="${p.id}"` }) : ""}</p>` : ""}${on ? `<div class="bxf-city__pbody">${fields(p.fields, now, `${where}/${e.id}/parts/${p.id}`)}</div>` : ""}</section>`;
    }).join("");
  }
  return { row, select, thing, lines, fields, identity, parts, label };
}
