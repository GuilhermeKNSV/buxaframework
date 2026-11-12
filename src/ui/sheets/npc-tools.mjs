import { openPopover } from "../base/popover.mjs";
import { notices } from "../base/notices.mjs";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/**
 * GM tools on NPC sheets (M7, board 30): right-click an attribute for its override form, the EDITED marker's ✕
 * clears it, right-click the level to set it with a preview of what it takes back. GM only; players never see them.
 * deps: { env, npc, progression }
 */
export function createNpcTools({ env, npc, progression }) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const sign = (n) => (n < 0 ? `−${Math.abs(n)}` : `+${n}`);

  function overrideForm(sheet, attrId, anchor) {
    const actor = sheet.actor;
    const st = progression.state(actor);
    const def = st.cfg.attributes.find((a) => a.id === attrId);
    if (!def) return;
    const cur = npc.read(actor).overrides[attrId] ?? {};
    const a = st.attributes[attrId];
    const row = (f, label) => `<label class="bxf-npcpop__k" for="bxf-ov-${f}">${label}</label><input id="bxf-ov-${f}" class="bxf-input" name="${f}" inputmode="numeric" value="${cur[f] ?? ""}">`;
    const html = `<form class="bxf-npcpop"><div class="bxf-npcpop__head">${esc(F("BUXA.Npc.Override", { name: def.label }))}</div>
      <div class="bxf-npcpop__body">${row("value", L("BUXA.Npc.Value"))}${row("modifier", L("BUXA.Npc.Modifier"))}${row("dice", L("BUXA.Npc.Dice"))}
      <p class="bxf-npcpop__hint">${esc(F("BUXA.Npc.OverrideHint", { value: a.base ?? a.value, modifier: sign(a.modifierBase ?? a.modifier), dice: `1d20` }))}</p></div>
      <div class="bxf-npcpop__foot"><button type="button" class="bxf-btn" data-npc-act="clear">${L("BUXA.Npc.ClearAll")}</button><button type="button" class="bxf-btn" data-npc-act="cancel">${L("BUXA.Npc.Cancel")}</button><button type="submit" class="bxf-btn bxf-btn--primary">${L("BUXA.Npc.Save")}</button></div></form>`;
    openPopover(sheet.element, anchor, html, {
      scope: sheet.bxfScope, className: "bxf-pop--npc",
      onClick: async (b, close) => {
        if (b.dataset.npcAct === "cancel") return close();
        if (b.dataset.npcAct === "clear") { await npc.clearOverride(actor, attrId); close(); }
      },
      onSubmit: async (form, close) => {
        const input = Object.fromEntries(["value", "modifier", "dice"].map((f) => [f, form.elements[f].value]));
        const res = await npc.setOverride(actor, attrId, input);
        if (!res.ok) { notices.warn(res.field ? F("BUXA.Npc.BadField", { field: L(`BUXA.Npc.${res.field[0].toUpperCase()}${res.field.slice(1)}`) }) : res.reason); return; }
        close();
      }
    });
    sheet.element.querySelector(".bxf-pop--npc input")?.focus();
  }

  function levelForm(sheet, anchor) {
    const actor = sheet.actor;
    const now = progression.state(actor).level;
    const html = `<form class="bxf-npcpop"><div class="bxf-npcpop__head">${esc(L("BUXA.Npc.Level"))}</div>
      <div class="bxf-npcpop__body"><label class="bxf-npcpop__k" for="bxf-lv">${esc(L("BUXA.Npc.LevelField"))}</label><input id="bxf-lv" class="bxf-input" name="level" inputmode="numeric" value="${now}">
      <p class="bxf-npcpop__hint" data-npc-preview></p></div>
      <div class="bxf-npcpop__foot"><button type="button" class="bxf-btn" data-npc-act="cancel">${L("BUXA.Npc.Cancel")}</button><button type="submit" class="bxf-btn bxf-btn--primary">${L("BUXA.Npc.Apply")}</button></div></form>`;
    openPopover(sheet.element, anchor, html, {
      scope: sheet.bxfScope, className: "bxf-pop--npc",
      onClick: (b, close) => { if (b.dataset.npcAct === "cancel") close(); },
      onSubmit: async (form, close) => {
        const level = Number(form.elements.level.value);
        const res = await progression.setLevel(actor, level);
        if (!res.ok && res.reason !== "no-change") { notices.warn(L(`BUXA.Sheet.Why.${res.reason}`) || res.reason); return; }
        close();
      }
    });
    const input = sheet.element.querySelector(".bxf-pop--npc input[name=level]");
    const preview = sheet.element.querySelector("[data-npc-preview]");
    // What the change takes back, before applying (R29, R33).
    const show = () => {
      const r = progression.previewLevel(actor, Number(input.value));
      if (!r.ok) { preview.textContent = ""; return; }
      const back = (r.refunds ?? []).map((x) => `${x.target} −${x.amount}`).join(", ");
      preview.textContent = `${F("BUXA.Npc.LevelHint", { from: r.from, to: r.to })}${back ? ` · ${back}` : ""}`;
    };
    input?.addEventListener("input", show);
    input?.focus();
    show();
  }

  function wire(sheet) {
    if (!npc.isNpc(sheet.actor)) return;
    sheet.bxfScope.listen(sheet.element, "contextmenu", (e) => {
      if (!env.game.user.isGM) return;
      const attr = e.target.closest?.("[data-attr]");
      const level = e.target.closest?.(".bxf-ps__badge");
      if (!attr && !level) return;
      e.preventDefault();
      e.stopPropagation();
      if (attr) overrideForm(sheet, attr.dataset.attr, attr);
      else levelForm(sheet, level);
    });
    sheet.bxfScope.listen(sheet.element, "click", (e) => {
      const clear = e.target.closest?.("[data-npc-clear]");
      if (clear && env.game.user.isGM) { e.stopPropagation(); npc.clearOverride(sheet.actor, clear.dataset.npcClear); }
    });
  }

  /** NPC settings (header ⋮, GM): Quick or Visual. */
  async function settings(sheet) {
    const actor = sheet.actor;
    const mode = npc.modeOf(actor);
    const pick = await env.foundry.applications.api.DialogV2.wait({
      window: { title: L("BUXA.Npc.Settings") }, classes: ["bxf", "bxf-dialog"], position: { width: 320 },
      content: `<p class="bxf-config__desc">${esc(L("BUXA.Npc.ModeHint"))}</p>`,
      buttons: [
        { action: "quick", label: L("BUXA.Npc.Quick"), default: mode === "quick" },
        { action: "visual", label: L("BUXA.Npc.Visual"), default: mode === "visual" }
      ]
    }).catch(() => null);
    if (pick && pick !== mode) await npc.setMode(actor, pick);
  }

  return { wire, settings };
}
