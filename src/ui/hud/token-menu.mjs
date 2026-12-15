import { fillEmptyDice } from "../../core/dice/fill-empty.mjs";
import { TEMPLATE_ROOT } from "../../data/module.mjs";
import { parseAmount, parseBonus, planChange, quickSteps } from "../../core/hud/amounts.mjs";
import { buildTokenCard } from "./token-menu-context.mjs";
import { notices } from "../base/notices.mjs";
import { setResourceValue } from "../base/hp-drop.mjs";

const pathOf = (icon) => (typeof icon?.path === "string" && icon.path.trim() ? icon.path.trim() : typeof icon === "string" ? icon : "");

/**
 * The token card (board 72 A, owner pick 2026-11-22). Right-clicking a token opens it beside the token instead of
 * Foundry's token HUD: name, one bar per Buxa resource with quick buttons, a field to type in (−12, +5,
 * =30, 2d6) and the mouse wheel (±1). "⋯" opens Foundry's own HUD. The GM gets it on every token; a player on the
 * tokens they own. Several selected tokens: one card, changes go to all of them.
 * Damage / heal on a resource linked to dnd5e HP goes through Actor5e#applyDamage (temp HP, damage reduction,
 * "damage taken %", stack rules); everything else (and Set) writes the value through progression.editResource.
 * Board 110 A: with one NPC, its actions are listed above the option chips: click rolls, right-click picks advantage,
 * disadvantage or a bonus for that roll (typed in the row), or edits it (GM).
 * deps: { env, progression, float(token, text, color, kind), steps() → [n], panels (token-menu-panels), killOf(tokens), onKill(tokens, close), actions (actions-tab) }
 */
export function createTokenMenu({ env, progression, float = () => {}, steps = () => null, panels = null, killOf = () => null, onKill = () => {}, actions = null }) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const doc = env.document;
  const box = doc.createElement("div");
  box.className = "bxf bxf-tm";
  box.hidden = true;
  box.setAttribute("role", "dialog");
  // The open option's panel sits beside the card.
  const side = doc.createElement("div");
  side.className = "bxf bxf-tm-side";
  side.hidden = true;
  let state = null;
  let wheel = null;

  const isGM = () => env.game.user?.isGM === true;

  /** The actors behind the tokens (a linked actor on two tokens counts once), with what this user may change. */
  function entriesOf(tokens) {
    const seen = new Set();
    const out = [];
    for (const t of tokens) {
      const actor = t.actor;
      if (!actor || seen.has(actor.uuid) || !(isGM() || actor.isOwner)) continue;
      seen.add(actor.uuid);
      const st = progression.state(actor);
      const cfg = st.cfg?.resources ?? [];
      out.push({
        token: t, actor, name: t.document?.name ?? t.name ?? actor.name,
        sub: actor.type === "character" ? F("BUXA.TokenMenu.Level", { n: st.level ?? 1 }) : L(`BUXA.TokenMenu.Type.${actor.type}`),
        color: "var(--bxf-text-strong)",
        resources: st.resources.map((r) => {
          const c = cfg.find((x) => x.id === r.id) ?? {};
          return { id: r.id, label: r.label, color: r.color, icon: pathOf(c.icon), value: r.value, max: r.max, hp: c.link === "hp",
            temp: c.link === "hp" ? Number(actor.system?.attributes?.hp?.temp) || 0 : 0 };
        })
      });
    }
    return out;
  }

  /** Beside the token's right edge (left of it when there is no room), never off screen. */
  function placeAt(token) {
    const c = env.canvas;
    if (!c?.ready || !token?.document) return;
    const view = c.app.view.getBoundingClientRect();
    const a = c.stage.worldTransform.apply({ x: token.x, y: token.y });
    const b = c.stage.worldTransform.apply({ x: token.x + token.w, y: token.y + token.h });
    const r = box.getBoundingClientRect();
    let left = view.left + b.x + 12;
    if (left + r.width > env.innerWidth - 8) left = view.left + a.x - r.width - 12;
    const top = Math.min(Math.max(8, view.top + a.y), env.innerHeight - r.height - 8);
    Object.assign(box.style, { left: `${Math.max(8, left)}px`, top: `${top}px` });
  }

  async function render({ focus = false } = {}) {
    if (!state) return;
    const entries = entriesOf(state.tokens);
    if (!entries.length) return close();
    state.entries = entries;
    const view = buildTokenCard(entries, {
      L, F, isGM: isGM(), canHud: true, mode: state.mode, open: state.open, typed: state.typed, steps: quickSteps(steps()),
      chips: panels?.chips(state.tokens, state.panel) ?? [], kill: killOf(state.tokens)
    });
    view.quick = panels?.quick?.(state.tokens) ?? [];
    state.open = view.bars.find((b) => b.open)?.id ?? null;
    const one = entries.length === 1 && actions?.shows(entries[0].actor) ? entries[0].actor : null;
    const acts = one ? actions.rows(one).filter((a) => a.usable) : [];
    view.acts = acts.length ? { label: L("BUXA.Actions.Tab"), rows: acts.map((a) => ({ ...a, bonus: state.bonus === a.id })) } : null;
    const had = doc.activeElement?.matches?.("[data-tm-in]") ? doc.activeElement.selectionStart : null;
    const mine = state;
    const html = await env.foundry.applications.handlebars.renderTemplate(`${TEMPLATE_ROOT}/hud/token-menu.hbs`, view);
    // Closed (Esc, token deleted, scene change) or reopened on another token while the template rendered.
    if (state !== mine) return;
    box.innerHTML = html;
    if (!box.parentElement) doc.body.append(box);
    box.hidden = false;
    placeAt(state.tokens[0]);
    await drawPanel();
    const bonusIn = box.querySelector("[data-tm-bonus]");
    if (bonusIn) { bonusIn.focus({ preventScroll: true }); return; }
    const input = box.querySelector("[data-tm-in]");
    if (input && (focus || had !== null)) {
      input.focus({ preventScroll: true });
      const at = had ?? input.value.length;
      input.setSelectionRange?.(at, at);
    }
  }

  function open(token) {
    const sel = (env.canvas?.tokens?.controlled ?? []).filter((t) => t.actor);
    const tokens = sel.includes(token) ? [token, ...sel.filter((t) => t !== token)] : [token];
    if (!entriesOf(tokens).length) return false;
    // Owner 2026-12-13: no Damage / Set switch ("it doesnt even change anything"): typed "=30" sets, the rest is a change.
    state = { tokens, mode: "damage", open: state?.tokens?.[0] === token ? state.open : null, typed: "", panel: null, bonus: null };
    render();
    return true;
  }

  function close() {
    state = null;
    box.hidden = true;
    box.replaceChildren();
    side.hidden = true;
    side.replaceChildren();
  }

  /** The open option's panel, beside the card (left of it when there is no room). */
  async function drawPanel() {
    const html = state?.panel ? panels?.html(state.panel, state.tokens) : null;
    if (!html) { side.hidden = true; side.replaceChildren(); return; }
    side.innerHTML = html;
    if (!side.parentElement) doc.body.append(side);
    side.hidden = false;
    const c = box.getBoundingClientRect();
    const r = side.getBoundingClientRect();
    const left = c.right + 8 + r.width > env.innerWidth - 8 ? c.left - r.width - 8 : c.right + 8;
    const top = Math.min(Math.max(8, c.top), env.innerHeight - r.height - 8);
    Object.assign(side.style, { left: `${Math.max(8, left)}px`, top: `${top}px` });
  }

  /** One change on the open (or a given) resource of every selected actor. */
  async function apply(id, parsed) {
    if (!state || !parsed?.ok) return;
    let amount = parsed.number;
    if (parsed.dice) {
      try { amount = fillEmptyDice(await new env.Roll(parsed.dice).evaluate()).total; } catch { return notices.warn(L("BUXA.TokenMenu.BadAmount")); }
    }
    if (!state) return;
    const mode = state.mode;
    for (const e of state.entries ?? []) {
      const r = e.resources.find((x) => x.id === id);
      if (!r) continue;
      const plan = planChange(r, parsed, amount, mode);
      try {
        if (plan.via === "damage") {
          await e.actor.applyDamage(plan.amount);
          float(e.token, `${plan.amount > 0 ? "−" : "+"}${Math.abs(plan.amount)} ${r.label}`, r.color || "#e05a5a", plan.amount > 0 ? "down" : "up");
        } else if (plan.via === "set") {
          // A typed lower HP in damage mode is a hit (damage reduction, temp HP); the other mode sets it as typed.
          const res = parsed.kind === "set" && mode === "damage" ? await setResourceValue({ env, progression, actor: e.actor, id, value: plan.value }) : await progression.editResource(e.actor, id, "value", plan.value);
          if (res?.ok === false) { notices.warn(L("BUXA.TokenMenu.Failed")); continue; }
          const d = res?.via === "damage" ? -res.lost : plan.value - r.value;
          if (!d) continue;
          float(e.token, `${d > 0 ? "+" : "−"}${Math.abs(d)} ${r.label}`, r.color || "#8c65c6", d > 0 ? "up" : "down");
        }
      } catch (error) {
        console.error("Buxa | token card change failed", error);
        notices.warn(L("BUXA.TokenMenu.Failed"));
      }
    }
    if (state) { state.typed = ""; render({ focus: true }); }
  }

  box.addEventListener("click", (e) => {
    if (!state) return;
    const t = e.target;
    const step = t.closest("[data-tm-step]");
    if (step) {
      const n = Number(step.dataset.tmStep);
      const id = step.closest("[data-tm-res]")?.dataset.tmRes;
      return apply(id, { ok: true, kind: "delta", sign: Math.sign(n), number: Math.abs(n) });
    }
    if (t.closest("[data-tm='hud']")) {
      const token = state.tokens[0];
      close();
      return token?.layer?.hud?.bind(token);
    }
    if (t.closest("[data-tm='kill']")) return onKill(state.tokens, close);
    const act = t.closest("[data-tm-act]");
    if (act && !t.closest("input")) return actions?.use(state.entries?.[0]?.actor, act.dataset.tmAct);
    // The GM's quick row (combat, initiative, sheet) runs like the GM panel's rows.
    if (t.closest("[data-tm-quick]")) return panels?.act(e, state.tokens).then((again) => { if (again && state) render(); });
    const opt = t.closest("[data-tm-opt]");
    if (opt) {
      const id = opt.dataset.tmOpt;
      const keep = panels?.chip(id, state.tokens, box) !== false;
      state.panel = keep && state.panel !== id ? id : null;
      return render();
    }
    const bar = t.closest("[data-tm-res]");
    if (bar && !t.closest("input, button") && bar.dataset.tmRes !== state.open) { state.open = bar.dataset.tmRes; state.typed = ""; return render({ focus: true }); }
    return undefined;
  });
  box.addEventListener("input", (e) => {
    if (!state || !e.target.matches?.("[data-tm-in]")) return;
    state.typed = e.target.value;
    render();
  });
  // Board 110 A: right-click an action for advantage, disadvantage, a bonus (typed in the row) or Edit.
  box.addEventListener("contextmenu", async (e) => {
    const act = e.target.closest?.("[data-tm-act]");
    if (!state || !act || !actions) return;
    e.preventDefault();
    e.stopPropagation();
    const pick = await actions.menu(state.entries?.[0]?.actor, act.dataset.tmAct, act);
    if (pick === "bonus" && state) { state.bonus = act.dataset.tmAct; render(); }
  });
  box.addEventListener("keydown", (e) => {
    if (!state) return;
    if (e.target.matches?.("[data-tm-bonus]")) {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); state.bonus = null; return void render(); }
      if (e.key !== "Enter") return;
      e.preventDefault();
      const n = parseBonus(e.target.value);
      const id = state.bonus;
      state.bonus = null;
      if (Number.isInteger(n) && n !== 0) actions?.use(state.entries?.[0]?.actor, id, { bonus: n });
      return void render();
    }
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); if (state.typed) { state.typed = ""; render({ focus: true }); } else close(); return; }
    if (e.key === "Enter" && e.target.matches?.("[data-tm-in]")) { e.preventDefault(); apply(state.open, parseAmount(state.typed, state.mode)); }
  });
  // Mouse wheel over a bar: ±1 each notch, written once the wheel stops (no write per notch).
  box.addEventListener("wheel", (e) => {
    const bar = e.target.closest?.("[data-tm-res]");
    if (!state || !bar) return;
    e.preventDefault();
    const id = bar.dataset.tmRes;
    if (wheel && wheel.id !== id) { clearTimeout(wheel.timer); wheel = null; }
    wheel ??= { id, n: 0, timer: null };
    wheel.n += e.deltaY < 0 ? 1 : -1;
    clearTimeout(wheel.timer);
    wheel.timer = setTimeout(() => {
      const { n } = wheel;
      wheel = null;
      if (n) apply(id, { ok: true, kind: "delta", sign: Math.sign(n), number: Math.abs(n) });
    }, 350);
  }, { passive: false });

  side.addEventListener("click", async (e) => { if (state && panels && (await panels.act(e, state.tokens))) render(); });
  // Closes on a click elsewhere (not on the card, its panel or the Give toolbox), Esc, a scene change or the token going.
  doc.addEventListener("pointerdown", (e) => { if (state && !box.contains(e.target) && !side.contains(e.target) && !e.target.closest?.(".bxf-gmt, .bxf-imenu")) close(); }, true);
  doc.addEventListener("keydown", (e) => { if (state && e.key === "Escape" && !box.contains(e.target)) close(); });
  env.Hooks.on("canvasPan", () => { if (state) placeAt(state.tokens[0]); });
  env.Hooks.on("canvasTearDown", close);
  env.Hooks.on("deleteToken", (d) => { if (state?.tokens.some((t) => t.id === d.id)) close(); });
  env.Hooks.on("refreshToken", (t) => { if (state?.tokens[0] === t) placeAt(t); });
  const redraw = (actor) => { if (state?.entries?.some((e) => e.actor === actor || e.actor?.uuid === actor?.uuid)) render(); };
  env.Hooks.on("updateActor", redraw);
  // A pinned item used up, given away or dropped by anyone redraws the card (multiplayer audit 2026-11-27).
  for (const h of ["updateItem", "createItem", "deleteItem"]) env.Hooks.on(h, (item) => redraw(item.parent));

  return { open, close, isOpen: () => Boolean(state), tokens: () => state?.tokens ?? [], render, box };
}
