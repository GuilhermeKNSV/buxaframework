import { MODULE_ID } from "../../data/module.mjs";

/**
 * The quick panel beside an effect on the map (owner 2026-12-24): what it does, when the pointer rests on it. It says
 * what the effect sheet says to this viewer, without the parts that act. integrations/token-effects sends the hook.
 * deps: { env, viewOf(actor, id, turns) → effect sheet view | null, template }
 */
export function installEffectTip({ env, viewOf, template }) {
  let el = null;
  let asked = 0;
  const hide = () => { asked += 1; el?.remove(); el = null; };

  env.Hooks.on(`${MODULE_ID}.effectHover`, async (at) => {
    hide();
    const mine = asked;
    const view = at ? viewOf(at.actor, at.id, at.turns) : null;
    if (!view) return;
    const fxs = { ...view, active: null, usedBy: null, description: "", empty: false, life: view.life ? { ...view.life, note: "" } : null };
    const html = await env.foundry.applications.handlebars.renderTemplate(template, { fxs });
    if (mine !== asked) return;
    el = Object.assign(env.document.createElement("div"), { className: "bxf bxf-fxtip", innerHTML: html });
    el.setAttribute("role", "tooltip");
    env.document.body.append(el);
    const { offsetWidth: w, offsetHeight: h } = el;
    // Over the icons, so neither they nor the unit are covered; under them when the screen ends above.
    const above = at.top - h - 6;
    el.style.left = `${Math.round(Math.max(8, Math.min(env.innerWidth - w - 8, at.x - w / 2)))}px`;
    el.style.top = `${Math.round(above >= 8 ? above : at.bottom + 8)}px`;
  });
}
