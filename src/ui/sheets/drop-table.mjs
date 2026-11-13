import { notices } from "../base/notices.mjs";
import { rarityColorVar, RARITIES } from "../../core/rarity.mjs";
import { makeEntry, withRange, presetWeights, quantityOdds, entryProblem, PRESETS, DROP_LIMITS } from "../../core/combat/drops.mjs";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/**
 * The drop table on an NPC sheet (M10-3, board 37; combat-death R23–R25, R35, R40). GM only, Inventory tab.
 * Rows are copies of items, never the NPC's own (R23). Drop any item on the box to add it (a sheet item, the Items
 * list, a compendium); right-click a row for chance, quantity, weights and where it lands (R24, R35).
 *
 * deps: { env, kill: { drops(actor), setDrops(actor, entries, o) }, capacity() → number }
 */
export function createDropTable({ env, kill, capacity = () => DROP_LIMITS.defaultCapacity }) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const rarityOf = (item) => {
    const r = item?.flags?.buxaframework?.item?.rarity;
    return RARITIES.includes(r) ? r : "common";
  };
  const shows = (actor) => env.game.user.isGM === true && actor?.type === "npc";

  function context(actor) {
    if (!shows(actor)) return null;
    const { entries, problems } = kill.drops(actor);
    return {
      title: F("BUXA.Drops.Title", { name: actor.name }),
      count: F("BUXA.Drops.Count", { n: entries.length, max: capacity() }),
      problems,
      rows: entries.map((e) => ({
        id: e.id, name: e.item.name, img: e.item.img, color: rarityColorVar(rarityOf(e.item)),
        chance: Math.round(e.chance * 10) / 10, qty: e.min === e.max ? String(e.min) : `${e.min}–${e.max}`,
        dest: L(`BUXA.Drops.Dest.${e.dest}`)
      }))
    };
  }

  async function save(actor, entries) {
    const res = await kill.setDrops(actor, entries, { isGM: env.game.user.isGM, capacity: capacity() });
    if (!res.ok) notices.warn(res.reason === "bad-entry" ? F("BUXA.Drops.Why.bad-entry", { why: res.why }) : L(`BUXA.Drops.Why.${res.reason}`));
    return res.ok;
  }

  /** Adds an item's data as a new entry. */
  async function add(actor, itemData) {
    const { entries } = kill.drops(actor);
    if (entries.length >= capacity()) { notices.warn(L("BUXA.Drops.Why.full")); return false; }
    const ok = await save(actor, [...entries, makeEntry(env.foundry.utils.randomID(), itemData)]);
    if (ok) notices.info(F("BUXA.Drops.Added", { name: itemData.name }));
    return ok;
  }

  /** A Buxa sheet item dropped on the drop box (inventory-tab's onDropOutside). */
  async function dropFromSheet(sheet, drop) {
    const box = drop.target?.closest?.("[data-bxf-drops]");
    const app = box && env.foundry.applications.instances.get(box.closest(".application")?.id);
    const item = sheet.actor.items.get(drop.id);
    if (!app?.actor || !item) return false;
    return add(app.actor, item.toObject());
  }

  // ---- The rule dialog (R24, R35) -----------------------------------------------------------------------

  const slider = (name, label, value, min, max, step = 1) => `<label class="bxf-drule__row"><span>${label}</span>
    <input type="range" name="${name}-r" min="${min}" max="${max}" step="${step}" value="${value}" data-twin="${name}">
    <input class="bxf-input" type="number" name="${name}" min="${min}" max="${max}" step="${step}" value="${value}" data-twin="${name}-r"></label>`;
  function weightsHtml(e) {
    const odds = quantityOdds(e);
    return `<div class="bxf-drule__presets">${PRESETS.map((p) => `<button type="button" data-preset="${p}">${L(`BUXA.Drops.Preset.${p}`)}</button>`).join("")}</div>
      <div class="bxf-drule__weights">${e.weights.list.map((w, i) => `<label><b>×${e.min + i}</b><input class="bxf-input" type="number" min="0" max="${DROP_LIMITS.weight}" name="w${i}" value="${w}"><small>${odds[i].pct.toFixed(odds[i].pct < 10 ? 1 : 0)}%</small></label>`).join("")}</div>`;
  }
  function formHtml(e) {
    return `<div class="bxf bxf-drule">
      <header class="bxf-drule__head" style="--c: ${rarityColorVar(rarityOf(e.item))}"><img src="${esc(e.item.img)}" alt=""><b>${esc(e.item.name)}</b></header>
      ${slider("chance", L("BUXA.Drops.Chance"), e.chance, 0, 100)}
      ${slider("min", L("BUXA.Drops.Min"), e.min, 1, DROP_LIMITS.qty)}
      ${slider("max", L("BUXA.Drops.Max"), e.max, 1, DROP_LIMITS.qty)}
      <div class="bxf-drule__row"><span>${L("BUXA.Drops.Where")}</span><div class="bxf-drule__chips">${["corpse", "ground"].map((d) => `<label><input type="radio" name="dest" value="${d}"${e.dest === d ? " checked" : ""}><span>${L(`BUXA.Drops.Dest.${d}`)}</span></label>`).join("")}</div></div>
      <label class="bxf-drule__toggle"><input type="checkbox" name="won"${e.weights.on ? " checked" : ""}><i class="bxf-drule__sw" aria-hidden="true"></i><span>${L("BUXA.Drops.Weights")}</span><small>${L("BUXA.Drops.WeightsHint")}</small></label>
      <div class="bxf-drule__wbox${e.weights.on ? "" : " is-off"}" data-wbox>${weightsHtml(e)}</div>
      <p class="bxf-drule__err" data-err hidden></p></div>`;
  }

  /** The entry as the form says. */
  function read(form, base) {
    const n = (k) => Number(form.elements[k]?.value);
    let min = Math.round(n("min"));
    let max = Math.round(n("max"));
    if (!Number.isFinite(min)) min = base.min;
    if (!Number.isFinite(max)) max = base.max;
    // Min and max stay ordered (R24): whichever was moved pushes the other.
    if (min > max) { if (form.dataset.last === "max") min = max; else max = min; }
    const list = base.weights.list.map((w, i) => { const v = Number(form.elements[`w${i}`]?.value); return Number.isFinite(v) ? Math.max(0, Math.min(DROP_LIMITS.weight, v)) : w; });
    const chance = Math.max(0, Math.min(100, Number.isFinite(n("chance")) ? n("chance") : base.chance));
    const ranged = withRange({ ...base, weights: { ...base.weights, list } }, min, max);
    return { ...ranged, chance, dest: form.elements.dest.value === "ground" ? "ground" : "corpse", weights: { ...ranged.weights, on: form.elements.won.checked } };
  }

  async function editRule(actor, id) {
    const { entries } = kill.drops(actor);
    let draft = entries.find((e) => e.id === id);
    if (!draft) return;
    const { DialogV2 } = env.foundry.applications.api;
    const sync = (form) => {
      draft = read(form, draft);
      for (const k of ["chance", "min", "max"]) { form.elements[k].value = draft[k]; form.elements[`${k}-r`].value = draft[k]; }
      const box = form.querySelector("[data-wbox]");
      box.classList.toggle("is-off", !draft.weights.on);
      const focus = env.document.activeElement?.name;
      box.innerHTML = weightsHtml(draft);
      if (focus?.startsWith("w")) form.elements[focus]?.focus();
      const err = form.querySelector("[data-err]");
      const why = entryProblem(draft);
      err.hidden = !why;
      err.textContent = why ? L("BUXA.Drops.Why.zero") : "";
    };
    const pick = await DialogV2.wait({
      window: { title: L("BUXA.Drops.Rule") },
      classes: ["bxf", "bxf-drule-dialog"],
      content: formHtml(draft),
      buttons: [
        { action: "remove", label: L("BUXA.Drops.Remove"), icon: "fa-solid fa-trash", callback: () => "remove" },
        { action: "save", label: L("BUXA.Drops.Save"), default: true, callback: (_e, btn) => { draft = read(btn.form, draft); return "save"; } }
      ],
      render: (_e, dialog) => {
        const form = dialog.element.querySelector("form");
        form.addEventListener("input", (ev) => {
          const t = ev.target;
          if (t.dataset.twin) form.elements[t.dataset.twin].value = t.value;
          const k = t.name.replace(/-r$/, "");
          if (k === "min" || k === "max") form.dataset.last = k;
          if (t.type === "range" || t.name.startsWith("w") || t.name === "won") sync(form);
        });
        form.addEventListener("change", () => sync(form));
        form.addEventListener("click", (ev) => {
          const p = ev.target.closest("[data-preset]");
          if (!p) return;
          draft = { ...read(form, draft), weights: { on: true, list: presetWeights(draft.min, draft.max, p.dataset.preset) } };
          form.elements.won.checked = true;
          const box = form.querySelector("[data-wbox]");
          box.innerHTML = weightsHtml(draft);
          sync(form);
        });
      },
      rejectClose: false
    });
    const now = kill.drops(actor).entries;
    if (pick === "remove") await save(actor, now.filter((e) => e.id !== id));
    else if (pick === "save") {
      if (entryProblem(draft)) { notices.warn(L("BUXA.Drops.Why.zero")); return; }
      await save(actor, now.map((e) => (e.id === id ? draft : e)));
    }
  }

  /** Right-click a row for its rule. Native drops (Items list, compendium) arrive through the sheet's _onDropItem. */
  function wire(sheet) {
    const el = sheet.element;
    sheet.bxfScope.listen(el, "contextmenu", (e) => {
      const row = e.target.closest?.("[data-drop-id]");
      if (!row) return;
      e.preventDefault();
      editRule(sheet.actor, row.dataset.dropId);
    });
  }

  return { context, wire, dropFromSheet, add, editRule, formHtml };
}
