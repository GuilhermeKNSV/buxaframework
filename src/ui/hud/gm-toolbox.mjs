import { readPlayedRules } from "../../core/items/played.mjs";
import { TEMPLATE_ROOT } from "../../data/module.mjs";
import { attachedOf } from "../../core/effects/attach.mjs";
import { isStack, maxOf } from "../../core/effects/stacks.mjs";
import { shortLine } from "../apps/effects-context.mjs";
import { rarityColorVar } from "../../core/rarity.mjs";
import { notices } from "../base/notices.mjs";
import { setResourceValue } from "../base/hp-drop.mjs";
import { relatedOf, giveView, resourcesView, amountOf } from "./gm-toolbox-context.mjs";

/**
 * GM Shortcut's toolbox (board 67 sections 2, 3, 4; owner 2026-11-21): right-click a token while GM Shortcut is on →
 * a small menu (Give stack, Give effect, Manage resources) and small panels next to the token. GM only.
 * Left-click a tile gives one at once; Shift+click takes one off; right-click: how many, how long, running timers.
 * deps: { env, moduleId, effectRuntime, effects (templates), progression, giveIcon(target), float(token, text, color) }
 */
export function createGmToolbox({ env, moduleId, effectRuntime, effects, progression, giveIcon = () => null, float = () => {} }) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const render = (name, ctx) => env.foundry.applications.handlebars.renderTemplate(`${TEMPLATE_ROOT}/hud/${name}.hbs`, ctx);
  env.Hooks.once("setup", () => env.foundry.applications.handlebars.loadTemplates({ "bxf-gmt-tile": `${TEMPLATE_ROOT}/hud/gm-tile.hbs` }));

  const box = document.createElement("div");
  box.className = "bxf bxf-gmt";
  box.hidden = true;
  let current = null; // { token, view: "menu" | "give" | "resources", tab, query, chip }

  function close() {
    current = null;
    box.hidden = true;
    box.replaceChildren();
  }

  /** Screen point at the token's right edge, or beside an anchor (the token card): never off screen. */
  let anchor = null;
  function placeAt(token) {
    if (!box.parentElement) document.body.append(box);
    const c = env.canvas;
    const view = c.app.view.getBoundingClientRect();
    const p = c.stage.worldTransform.apply({ x: token.x + token.w, y: token.y });
    box.hidden = false;
    const r = box.getBoundingClientRect();
    const a = anchor?.isConnected && !anchor.hidden ? anchor.getBoundingClientRect() : null;
    let left = a ? a.right + 8 : view.left + p.x + 10;
    if (a && left + r.width > window.innerWidth - 8) left = a.left - r.width - 8;
    left = Math.min(left, window.innerWidth - r.width - 8);
    const top = Math.min(Math.max(8, a ? a.top : view.top + p.y), window.innerHeight - r.height - 8);
    Object.assign(box.style, { left: `${Math.max(8, left)}px`, top: `${top}px` });
  }

  const actorOf = () => current?.token?.actor ?? null;
  const onActor = (actor) => {
    const m = new Map();
    for (const { instance } of effectRuntime.list(actor)) if (instance.template) m.set(instance.template, (m.get(instance.template) ?? 0) + instance.stacks);
    return m;
  };
  const nowLine = (actor) => effectRuntime.list(actor).slice(0, 4).map(({ instance: i }) => (isStack(i.effect) || i.stacks > 1 ? `${i.name} ${i.stacks}` : i.name)).join(" · ");
  const head = (actor) => ({ name: actor.name, img: actor.img, color: "var(--bxf-accent)", now: nowLine(actor) });

  // ---- the menu ---------------------------------------------------------------------------------------------
  async function openMenu(token) {
    if (!token?.actor) return;
    anchor = null;
    current = { token, view: "menu" };
    box.innerHTML = await render("gm-menu", head(token.actor));
    placeAt(token);
    box.querySelector("button")?.focus({ preventScroll: true });
  }

  // ---- related stacks and effects -------------------------------------------------------------------------
  const effectUuids = (item) => {
    const rules = readPlayedRules(item._source?.flags?.[moduleId]);
    if (!rules) return [];
    const things = (Array.isArray(rules.things) ? rules.things : []).filter((t) => t.kind === "effect").map((t) => t.uuid);
    // Board 68 C: the stacks an item gives, needs, uses up or checks.
    const stackRows = (Array.isArray(rules.stacks) ? rules.stacks : []).flatMap((r) => [r.uuid, r.then?.uuid]);
    return [...attachedOf(rules, "use"), ...attachedOf(rules, "equipped")].map((a) => a.uuid).concat(things, stackRows).filter(Boolean);
  };
  function sources(actor) {
    const out = [];
    for (const item of actor.items ?? []) { const u = effectUuids(item); if (u.length) out.push({ from: "self", label: item.name, uuids: u }); }
    // What the players use: every player character's items and skills (owner: “when managing a boss, I want Bleed,
    // Poison and Ignite from the players”).
    for (const a of env.game.actors ?? []) {
      if (a === actor || a.type !== "character" || !a.hasPlayerOwner) continue;
      for (const item of a.items ?? []) { const u = effectUuids(item); if (u.length) out.push({ from: "players", label: F("BUXA.GmShortcut.FromItem", { who: a.name, item: item.name }), uuids: u }); }
    }
    // What the others on this scene can put on it (their items used on someone else).
    const seen = new Set([actor.id]);
    for (const t of env.canvas?.tokens?.placeables ?? []) {
      const a = t.actor;
      if (!a || seen.has(a.id) || (a.type === "character" && a.hasPlayerOwner)) continue;
      seen.add(a.id);
      for (const item of a.items ?? []) {
        const rules = readPlayedRules(item._source?.flags?.[moduleId]);
        const u = rules ? attachedOf(rules, "use").filter((x) => x.target !== "self").map((x) => x.uuid).concat((rules.stacks ?? []).filter((r) => r.who === "target" && r.kind === "give").map((r) => r.uuid)) : [];
        if (u.length) out.push({ from: "scene", label: F("BUXA.GmShortcut.FromItem", { who: a.name, item: item.name }), uuids: u });
      }
    }
    return out;
  }
  const templates = () => effects.list().map((r) => ({ uuid: r.uuid, name: r.name, img: r.img, rarity: r.rarity, stack: isStack(r.effect), max: r.effect.counter?.max ?? 0, line: shortLine(r.effect, { L, F }), effect: r.effect }));

  // ---- Give stack / Give effect ---------------------------------------------------------------------------
  async function openGive(token, tab = "stacks", { anchor: at = null } = {}) {
    anchor = at;
    current = { token, view: "give", tab, query: "", chip: "all" };
    await drawGive(true);
  }

  async function drawGive(place = false) {
    const actor = actorOf();
    if (!actor) return close();
    const focused = document.activeElement?.matches?.("[data-gmt-search]");
    const on = onActor(actor);
    const view = giveView(current, { templates: templates(), onActor: on, related: relatedOf(on, sources(actor)), L, F });
    box.innerHTML = await render("gm-give", { ...head(actor), ...view });
    if (place) placeAt(current.token);
    const input = box.querySelector("[data-gmt-search]");
    if (place || focused) { input?.focus({ preventScroll: true }); input?.setSelectionRange?.(input.value.length, input.value.length); }
  }

  async function give(uuid, o = {}) {
    const actor = actorOf();
    if (!actor) return;
    const res = await effectRuntime.apply(actor, uuid, { via: "api", source: { item: null, name: L("BUXA.GmShortcut.Gm") }, ...o });
    if (!res?.ok) notices.warn(L(`BUXA.FxChip.Why.${res?.reason ?? "failed"}`));
    else if (!res.added && res.action === "same") notices.info(F("BUXA.GmShortcut.AtMax", { name: res.name }));
    if (current?.view === "give") await drawGive();
  }

  async function takeOne(uuid) {
    const actor = actorOf();
    const found = actor ? effectRuntime.list(actor).find((x) => x.instance.template === uuid) : null;
    if (!found) return;
    const res = await effectRuntime.takeStacks(actor, found.id, 1, { force: true, reason: "gm" });
    if (!res.ok) notices.warn(L("BUXA.GmShortcut.CannotTake"));
    if (current?.view === "give") await drawGive();
  }

  /** Right-click a tile: how many, how long, what the timers already running do. */
  async function configure(tile, uuid) {
    const t = templates().find((x) => x.uuid === uuid);
    const actor = actorOf();
    if (!t || !actor) return;
    const e = t.effect;
    const timed = e.mode === "timed" && (!t.stack || e.counter?.timers !== "none");
    const have = onActor(actor).get(uuid) ?? 0;
    const into = t.stack && e.counter?.atMax === "turn" ? effects.list().find((x) => x.uuid === e.counter.into?.uuid)?.name : null;
    const html = await render("gm-configure", {
      name: t.name, color: rarityColorVar(t.rarity), stack: t.stack, timed, turns: e.turns,
      now: t.stack ? (t.max > 0 ? F("BUXA.GmShortcut.NowOf", { n: have, max: t.max }) : F("BUXA.GmShortcut.Now", { n: have })) : "",
      timers: t.stack && timed && have > 0,
      again: ["", "refresh", "keep"].map((v) => ({ value: v, label: L(`BUXA.GmShortcut.Again.${v || "set"}`), on: !v })),
      note: into ? F("BUXA.GmShortcut.TurnsInto", { max: t.max, name: into }) : "",
      give: L(t.stack ? "BUXA.GmShortcut.Give" : "BUXA.GmShortcut.Apply")
    });
    const pop = document.createElement("div");
    pop.className = "bxf-gmt__pop";
    pop.innerHTML = html;
    box.querySelector(".bxf-gmt__pop")?.remove();
    box.append(pop);
    const tr = tile.getBoundingClientRect();
    const br = box.getBoundingClientRect();
    pop.style.left = `${Math.min(tr.left - br.left, br.width - 250)}px`;
    pop.style.top = `${tr.bottom - br.top + 4}px`;
    const form = pop.querySelector("form");
    let again = "";
    form.addEventListener("click", (ev) => {
      const step = ev.target.closest("[data-step]");
      if (step) { const i = form.elements.count; i.value = String(Math.max(1, amountOf(i.value) + Number(step.dataset.step))); }
      const ag = ev.target.closest("[data-again]");
      if (ag) { again = ag.dataset.again; for (const b of form.querySelectorAll("[data-again]")) b.classList.toggle("is-on", b === ag); }
    });
    form.addEventListener("submit", (ev) => {
      ev.preventDefault();
      const count = form.elements.count ? amountOf(form.elements.count.value) : 1;
      const turns = form.elements.turns ? amountOf(form.elements.turns.value) : undefined;
      pop.remove();
      give(uuid, { count, ...(turns && turns !== e.turns ? { turns } : {}), ...(again ? { again } : {}) });
    });
    form.querySelector("input")?.focus();
    form.querySelector("input")?.select?.();
  }

  // ---- Manage resources -----------------------------------------------------------------------------------
  async function openResources(token) {
    current = { token, view: "resources" };
    await drawResources(true);
  }

  async function drawResources(place = false) {
    const actor = actorOf();
    if (!actor) return close();
    const st = progression.state(actor);
    const rows = resourcesView(st.resources, (id) => giveIcon({ kind: "resource", key: id, field: "value" }));
    box.innerHTML = await render("gm-resources", { ...head(actor), rows, editMax: L("BUXA.GmShortcut.EditMax"), minus: L("BUXA.GmShortcut.Minus"), plus: L("BUXA.GmShortcut.Plus"), amount: L("BUXA.GmShortcut.Amount") });
    if (place) placeAt(current.token);
    box.querySelector("[data-res-amount]")?.focus({ preventScroll: true });
    box.querySelector("[data-res-amount]")?.select?.();
  }

  async function changeResource(row, sign) {
    const actor = actorOf();
    const id = row?.dataset.res;
    if (!actor || !id) return;
    const amount = amountOf(row.querySelector("[data-res-amount]")?.value);
    const r = progression.state(actor).resources.find((x) => x.id === id);
    if (!r) return;
    const next = Math.max(0, Math.min(r.max, r.value + sign * amount));
    if (next === r.value) return;
    const res = await setResourceValue({ env, progression, actor, id, value: next });
    if (res?.ok === false) return notices.warn(L("BUXA.GmShortcut.ResFailed"));
    const moved = res?.via === "damage" ? -res.lost : next - r.value;
    if (moved) float(current.token, `${moved > 0 ? "+" : "−"}${Math.abs(moved)} ${r.label}`, r.color || "#8c65c6", moved > 0 ? "up" : "down");
    const keep = row.querySelector("[data-res-amount]")?.value;
    await drawResources();
    const again = box.querySelector(`[data-res="${CSS.escape(id)}"] [data-res-amount]`);
    if (again) { again.value = keep; again.focus({ preventScroll: true }); again.select?.(); }
  }

  async function editMax(row) {
    const actor = actorOf();
    const id = row?.dataset.res;
    const r = actor ? progression.state(actor).resources.find((x) => x.id === id) : null;
    if (!r) return;
    const span = row.querySelector("[data-res-max]");
    const input = document.createElement("input");
    input.type = "text";
    input.value = String(r.max);
    input.className = "bxf-gmt__maxin";
    input.setAttribute("aria-label", L("BUXA.GmShortcut.EditMax"));
    span.replaceWith(input);
    input.focus();
    input.select();
    let finished = false; // Enter/Escape then the blur from the redraw: run once
    const done = async (save) => {
      if (finished) return;
      finished = true;
      const n = Number(input.value);
      if (save && Number.isFinite(n) && n >= 0 && n !== r.max) await progression.editResource(actor, id, "max", Math.round(n));
      await drawResources();
    };
    input.addEventListener("keydown", (ev) => { if (ev.key === "Enter") { ev.preventDefault(); done(true); } if (ev.key === "Escape") { ev.stopPropagation(); done(false); } });
    input.addEventListener("blur", () => done(true), { once: true });
  }

  // ---- events ---------------------------------------------------------------------------------------------
  box.addEventListener("click", (ev) => {
    if (!current) return;
    const b = ev.target.closest("[data-gmt]");
    if (b?.dataset.gmt === "close") return close();
    if (b?.dataset.gmt === "stacks" || b?.dataset.gmt === "effects") return openGive(current.token, b.dataset.gmt);
    if (b?.dataset.gmt === "resources") return openResources(current.token);
    const tab = ev.target.closest("[data-gmt-tab]");
    if (tab) { current.tab = tab.dataset.gmtTab; current.chip = "all"; return drawGive(); }
    const chip = ev.target.closest("[data-gmt-chip]");
    if (chip) { current.chip = chip.dataset.gmtChip; return drawGive(); }
    const tile = ev.target.closest("[data-gmt-give]");
    if (tile && !ev.target.closest(".bxf-gmt__pop")) return ev.shiftKey ? takeOne(tile.dataset.gmtGive) : give(tile.dataset.gmtGive, { count: 1 });
    const op = ev.target.closest("[data-res-op]");
    if (op) return changeResource(op.closest("[data-res]"), Number(op.dataset.resOp));
    if (ev.target.closest("[data-res-maxedit]")) return editMax(ev.target.closest("[data-res]"));
    return undefined;
  });
  box.addEventListener("contextmenu", (ev) => {
    const tile = ev.target.closest("[data-gmt-give]");
    if (!tile) return;
    ev.preventDefault();
    configure(tile, tile.dataset.gmtGive);
  });
  box.addEventListener("input", (ev) => {
    if (!ev.target.matches("[data-gmt-search]") || !current) return;
    current.query = ev.target.value;
    clearTimeout(box.bxfTimer);
    box.bxfTimer = setTimeout(() => drawGive(), 120);
  });
  box.addEventListener("keydown", (ev) => {
    if (!current) return;
    if (ev.target.matches("[data-res-amount]") && ev.key === "Enter") { ev.preventDefault(); return changeResource(ev.target.closest("[data-res]"), ev.shiftKey ? -1 : 1); }
    if (current.view === "menu" && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
      const k = { s: "stacks", e: "effects", r: "resources" }[ev.key.toLowerCase()];
      if (k) { ev.preventDefault(); return k === "resources" ? openResources(current.token) : openGive(current.token, k); }
    }
    return undefined;
  });
  // Esc or a click anywhere else (the scene included) closes it.
  document.addEventListener("keydown", (ev) => { if (ev.key === "Escape" && current && !ev.target.closest?.(".bxf-gmt__maxin")) { const pop = box.querySelector(".bxf-gmt__pop"); if (pop) pop.remove(); else close(); ev.stopPropagation(); } }, true);
  document.addEventListener("pointerdown", (ev) => { if (current && !box.contains(ev.target)) close(); }, true);

  return { openMenu, openGive, openResources, close, isOpen: () => Boolean(current), maxOf };
}
