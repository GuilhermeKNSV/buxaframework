import { AREA_COLORS, AREA_KINDS } from "../../core/scene/areas.mjs";
import { isDefaultZoneName } from "../../core/scene/zones.mjs";
import { planLead, planZone } from "../../core/mapping/areas.mjs";
import { planTrapSet } from "../../core/mapping/trapdoors.mjs";
import { LIGHTS, presetOf } from "../../core/mapping/objects.mjs";
import { LOOKS } from "../../core/mapping/parse.mjs";
import { TEMPLATE_ROOT } from "../../data/module.mjs";
import { openItemMenu } from "../base/item-menu.mjs";
import { numberOf } from "../base/kit.mjs";

/**
 * The card beside the map (board 135 B): what is selected and its settings, or the presets of the tool in hand. Empty: hidden.
 * deps: { env, el, tools, fail, scene, places(except) → [{ id, label }], goto(level, regionId), page() (the Zones page: zones have
 *         the same fields here), outside(fn) (runs what the page writes, with one undo) }
 */
const NIGHT = 0.15;
const ICONS = { wall: "block-brick", door: "door-closed", window: "table-cells-large", light: "lightbulb", stairs: "stairs", fall: "person-falling", trapdoor: "dungeon", trap: "dungeon", token: "chess-pawn", item: "cube" };
const ZONES = AREA_KINDS;
const PASS = ["move", "sight", "light", "sound"];
export function createMapCard({ env, el, tools, fail, scene, places, goto, page, outside }) {
  const L = (k) => env.game.i18n.localize(`BUXA.Mapping.Edit.${k}`);
  const all = (list, f) => list.length > 0 && list.every(f);
  const presets = (on) => Object.keys(LIGHTS).map((id) => ({ id, label: L(`Light.${id}`), color: LIGHTS[id].color, on: id === on }));

  const kindLabel = (k) => env.game.i18n.localize(`BUXA.Area.Kind.${k}`);
  const zones = (list, on) => list.map((id) => ({ id, label: kindLabel(id), color: AREA_COLORS[id], on: id === on }));
  /** One area: where it leads, or the settings of its kind. */
  function area(c, a) {
    if (a.kind === "trapdoor") {
      return Object.assign(c, { title: L("Tool.trap"), states: [[0, "Closed"], [1, "Opened"]].map(([id, k]) => ({ id, label: L(k), on: Number(a.open) === id })), all: { on: a.all } });
    }
    const linked = a.kind === "stairs" || a.kind === "fall";
    c.title = linked ? L(`Tool.${a.kind}`) : kindLabel(a.kind);
    if (!linked) return Object.assign(c, { icon: "vector-square", zones: zones(ZONES, a.kind), name: a.name, id: a.id, own: page()?.fields(scene.regions.get(a.id)) ?? "" });
    const to = a.kind === "stairs" ? a.other?.level : a.zone.level;
    c.lead = { label: to === "below" ? L("Below") : places().find((p) => p.id === to)?.label ?? L("Nowhere"), other: Boolean(a.other) };
    if (a.kind === "stairs") c.step = { on: ["instant", "ask", "button"].map((id) => ({ id, label: L(`Step.${id}`), on: a.zone.type === id })), text: a.zone.type === "instant" ? null : { key: a.zone.type === "ask" ? "text" : "button", value: a.zone.type === "ask" ? a.zone.text : a.zone.button, hint: env.game.i18n.localize(a.zone.type === "ask" ? "BUXA.Zone.Ask" : "BUXA.Zone.Go"), label: env.game.i18n.localize(a.zone.type === "ask" ? "BUXA.Zone.Text" : "BUXA.Zone.Button") }, fade: a.zone.fade };
    return c;
  }

  function context() {
    const { walls, lights, regions, things } = tools.selection, n = walls.length + lights.length + regions.length + things.length;
    if (!n) {
      if (tools.tool === "light") return { title: L("Tool.light"), icon: "lightbulb", presets: presets(tools.preset) };
      if (tools.tool === "wall") return { title: L("Tool.wall"), icon: "block-brick", join: true };
      if (tools.tool === "zone") return { title: L("Tool.zone"), icon: "vector-square", zones: zones(ZONES.filter((k) => k !== "forbidden"), tools.zone) };
      return null;
    }
    if (n === 1 && regions.length) return area({ icon: ICONS[regions[0].kind], remove: true }, regions[0]);
    const kinds = new Set([...walls.map((w) => w.kind), ...(lights.length ? ["light"] : []), ...regions.map((a) => a.kind), ...things.map((t) => t.type)]), one = kinds.size === 1 ? [...kinds][0] : null;
    const icon = ICONS[one] ?? "object-group";
    const c = { title: n === 1 ? things[0]?.name ?? L(`Tool.${one}`) : env.game.i18n.format("BUXA.Mapping.Edit.Many", { n }), icon, remove: true };
    if (things.length === n) {
      if (one === "token") c.show = { on: all(things, (t) => !t.hidden) };
      if (things.some((t) => t.storage)) c.fix = { on: all(things.filter((t) => t.storage), (t) => t.pinned) };
      const same = (f) => (all(things, (t) => f(t) === f(things[0])) ? f(things[0]) : "–");
      c.keys = { size: same((t) => (t.type === "token" ? `${Number(t.scale.toFixed(2))}×` : `${t.scale}%`)), turn: same((t) => `${t.rot}°`) };
    }
    if (walls.length === n) {
      c.kinds = ["wall", "door", "window"].map((id) => ({ id, label: L(`Tool.${id}`), on: one === id }));
      if (one === "door") {
        c.states = [[0, "Closed"], [1, "Opened"], [2, "Locked"]].map(([id, k]) => ({ id, label: L(k), on: all(walls, (w) => w.ds === id) }));
        c.secret = { on: all(walls, (w) => w.door === 2) };
      }
      c.pass = PASS.map((id) => ({ id, label: L(`Pass.${id}`), on: all(walls, (w) => w[id] === 0) }));
    }
    if (lights.length === n) {
      const f = lights[0].config;
      c.presets = presets(all(lights, (l) => presetOf(l.config) === presetOf(f)) ? presetOf(f) : null);
      c.light = { bright: f.bright, dim: f.dim, color: f.color ?? "#ffffff", alpha: f.alpha, lit: all(lights, (l) => !l.hidden), night: all(lights, (l) => l.config.darkness?.min > 0) };
    }
    return c;
  }

  let run = 0;
  async function draw() {
    const c = context(), mine = (run += 1);
    if (!c) { el.hidden = true; el.replaceChildren(); return; }
    if (el.querySelector("input[type=range]:active") || env.document.querySelector("[data-bxf-colpick]")) return;
    const html = await env.foundry.applications.handlebars.renderTemplate(`${TEMPLATE_ROOT}/mapping/card.hbs`, { c });
    if (mine !== run) return;
    const held = el.contains(env.document.activeElement) ? env.document.activeElement.dataset.keep : null;
    el.innerHTML = html;
    el.hidden = false;
    if (held) el.querySelector(`[data-keep="${held}"]`)?.focus();
  }

  const walls = (f) => tools.update({ walls: tools.selection.walls.map((w) => ({ _id: w.id, ...f(w) })) });
  const lights = (f) => tools.update({ lights: tools.selection.lights.map((l) => ({ _id: l.id, ...f(l) })) });
  const config = (f) => lights((l) => ({ config: { ...l.config, ...f(l.config) } }));
  const set = (change) => { const a = tools.selection.regions[0]; return tools.act(() => planZone(scene._source, a.id, change)); };
  const trap = (change) => { const { id } = tools.selection.regions[0]; return tools.act(() => planTrapSet(scene._source, id, change)); };
  const num = (v) => Math.max(0, Math.min(1000, Number(v) || 0));
  const ACT = {
    kind: (b) => walls(() => LOOKS[b.dataset.value]),
    state: (b) => (tools.selection.regions[0]?.kind === "trapdoor" ? trap({ open: b.dataset.value === "1" }) : walls(() => ({ ds: Number(b.dataset.value) }))),
    preset: (b) => {
      const id = b.dataset.value;
      tools.pickPreset(id);
      return tools.selection.lights.length ? config(() => ({ ...LIGHTS[id], animation: { ...LIGHTS[id].animation } })) : draw();
    },
    zone: (b) => {
      const id = b.dataset.value, a = tools.selection.regions[0];
      if (!a) { tools.pickZone(id); return draw(); }
      if (a.kind === id) return null;
      const n = scene.regions.filter((r) => page().kindOf(r) === id).length + 1;
      return outside(async () => { await page().on({ kind: "text", name: "kind", value: id, id: a.id }); if (isDefaultZoneName(a.name, ZONES.map(kindLabel))) await page().on({ kind: "text", name: "name", value: `${kindLabel(id)} ${n}`, id: a.id }); });
    },
    lead: async (b) => {
      const a = tools.selection.regions[0], list = places(a.kind === "stairs" ? tools.level() : null).filter((p) => p.id !== tools.level());
      const to = await openItemMenu({ anchor: b, title: L("LeadsTo"), entries: [...(a.kind === "fall" ? [{ key: "below", label: L("Below"), icon: "" }] : []), ...list.map((p) => ({ key: p.id, label: p.label, icon: "" }))] });
      if (!to) return null;
      return tools.act(() => (a.kind === "fall" ? planZone(scene._source, a.id, { level: to }) : planLead(scene._source, a.id, to)));
    },
    other: () => { const { other } = tools.selection.regions[0]; return goto(other.level, other.id); },
    step: (b) => set({ type: b.dataset.value }),
    size: (b) => tools.size(Number(b.dataset.value)), turn: (b) => tools.turn(Number(b.dataset.value)),
    join: () => tools.join(), remove: () => tools.remove()
  };
  const SET = {
    all: (i) => trap({ all: i.checked }),
    show: (i) => tools.things((t) => (t.type === "token" ? { hidden: !i.checked } : {})),
    fix: (i) => tools.things((t) => (t.storage ? { pinned: i.checked } : {})),
    fade: (i) => set({ fade: i.checked }),
    says: (i) => set({ [i.dataset.key]: i.value.trim().slice(0, 120) }),
    secret: (i) => walls(() => ({ door: i.checked ? 2 : 1 })),
    pass: (i) => walls(() => ({ [i.value]: i.checked ? 0 : 20 })),
    bright: (i) => config((c) => ({ bright: num(i.value), dim: Math.max(c.dim, num(i.value)) })),
    dim: (i) => config((c) => ({ dim: num(i.value), bright: Math.min(c.bright, num(i.value)) })),
    color: (i) => config(() => ({ color: i.value })),
    alpha: (i) => config(() => ({ alpha: Number(i.value) })),
    lit: (i) => lights(() => ({ hidden: !i.checked })),
    night: (i) => config((c) => ({ darkness: { ...c.darkness, min: i.checked ? NIGHT : 0 } }))
  };
  const act = (fn) => { Promise.resolve().then(fn).catch(fail); };
  // The Zones page's own controls (ui/base/kit) go to the page.
  const send = (kind, name, value, t) => { const id = t.closest("[data-id]").dataset.id; act(() => outside(() => page().on({ kind, name, value, id, el: t }))); };
  el.addEventListener("click", (e) => {
    const t = e.target.closest("[data-id] :is([data-step], [data-set], [data-flip], [data-act])");
    if (!t) return;
    const d = t.dataset;
    if (d.step !== undefined) { const i = t.parentElement.querySelector("[data-num]"), n = numberOf(i, Number(d.by)); if (n !== null) { i.value = n; send("num", i.dataset.num, n, i); } } else if (d.set !== undefined) send("set", d.set, d.value, t);
    else if (d.flip !== undefined) send("flip", d.flip, t.getAttribute("aria-checked") !== "true", t); else send("act", d.act, d.value ?? null, t);
  });
  el.addEventListener("change", (e) => { const t = e.target; if (!t.closest("[data-id]")) return; if (t.matches("[data-num]")) send("num", t.dataset.num, numberOf(t), t); else if (t.matches("[data-text]")) send("text", t.dataset.text, t.value, t); });
  el.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.matches("input[type=text]")) e.target.blur(); });
  el.addEventListener("click", (e) => { const b = e.target.closest("[data-do]"); if (b) act(() => ACT[b.dataset.do](b)); });
  el.addEventListener("change", (e) => { const fn = SET[e.target.name]; if (fn) act(() => fn(e.target)); });
  el.addEventListener("input", (e) => { if (e.target.name === "bright" || e.target.name === "dim") tools.preview({ [e.target.name]: num(e.target.value) }); });
  return { draw: () => draw().catch(fail) };
}
