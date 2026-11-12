import { TEMPLATE_ROOT } from "../../data/module.mjs";
import { rarityColorVar } from "../../core/rarity.mjs";

/**
 * Rows of the "who gets it?" picker (M5-6; design m5/UseEffects board 13). Pure.
 * tokens: [{ uuid (actor), name, img, self, targeted, distance: number | null }] → you first, then targeted, then nearest;
 * one row per actor; the targeted ones start ticked.
 */
export function buildTargetRows(tokens, { units = "", localize: L }) {
  const seen = new Set();
  const rows = [];
  const rank = (t) => (t.self ? 0 : t.targeted ? 1 : 2);
  for (const t of [...tokens].sort((a, b) => rank(a) - rank(b) || (a.distance ?? Infinity) - (b.distance ?? Infinity) || a.name.localeCompare(b.name))) {
    if (seen.has(t.uuid)) continue;
    seen.add(t.uuid);
    rows.push({
      uuid: t.uuid, name: t.name, img: t.img, checked: t.targeted === true,
      tag: t.self ? L("BUXA.Pick.You") : t.targeted ? L("BUXA.Pick.Targeted") : "",
      distance: t.self || t.distance == null ? "" : `${Math.round(t.distance)} ${units}`.trim()
    });
  }
  return rows;
}

/**
 * The picker for attached effects set to "Ask". Resolves the chosen actor uuids, or null when closed (the use is
 * then cancelled and nothing is spent). deps: { env }
 */
export function createTargetPicker({ env }) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);

  function sceneTokens(actor) {
    const { canvas, game } = env;
    const placed = (canvas?.tokens?.placeables ?? []).filter((t) => t.actor && (game.user.isGM || !t.document.hidden));
    const mine = placed.find((t) => t.actor === actor || t.actor?.uuid === actor.uuid) ?? null;
    const targeted = new Set([...(game.user.targets ?? [])].map((t) => t.actor?.uuid));
    const dist = (t) => {
      if (!mine || t === mine) return null;
      try { return canvas.grid.measurePath([mine.center, t.center]).distance; } catch { return null; }
    };
    const rows = placed.map((t) => ({ uuid: t.actor.uuid, name: t.document.name || t.actor.name, img: t.document.texture?.src || t.actor.img, self: t.actor.uuid === actor.uuid, targeted: targeted.has(t.actor.uuid), distance: dist(t) }));
    if (!rows.some((r) => r.self)) rows.push({ uuid: actor.uuid, name: actor.name, img: actor.img, self: true, targeted: false, distance: null });
    return rows;
  }

  return async function pickTargets(item, _attachment, template) {
    const rows = buildTargetRows(sceneTokens(item.actor), { units: env.canvas?.scene?.grid?.units ?? "", localize: L });
    const content = await env.foundry.applications.handlebars.renderTemplate(`${TEMPLATE_ROOT}/effects/target-picker.hbs`, {
      rows, effect: template.name, color: rarityColorVar(template.rarity)
    });
    const chosen = (root) => [...root.querySelectorAll("[data-pick]:checked")].map((i) => i.value);
    const result = await env.foundry.applications.api.DialogV2.wait({
      window: { title: F("BUXA.Pick.Title", { item: item.name, effect: template.name }) },
      classes: ["bxf", "bxf-dialog", "bxf-pick"], position: { width: 380 }, content,
      buttons: [
        { action: "cancel", label: L("BUXA.Common.Cancel"), callback: () => null },
        { action: "apply", label: L("BUXA.Pick.Apply"), default: true, callback: (_e, button, dialog) => chosen(dialog.element ?? button.form) }
      ],
      render: (_event, dialog) => {
        const root = dialog.element;
        const btn = root.querySelector('button[data-action="apply"]');
        const sync = () => {
          const n = chosen(root).length;
          if (!btn) return;
          btn.disabled = n === 0;
          (btn.querySelector("span") ?? btn).textContent = n ? F("BUXA.Pick.ApplyTo", { n }) : L("BUXA.Pick.Apply");
        };
        root.addEventListener("change", sync);
        sync();
      }
    });
    return Array.isArray(result) ? result : null;
  };
}
