import { deepClone } from "../../core/deep.mjs";
import { nativeEquipTypes, GRANT_LIMITS } from "../../core/equipment/item-rules.mjs";

/**
 * Configure → Equipment edits (M5-4; design m5/ConfigEquip). Clicks and the cells field change the draft;
 * "Adjust per slot size…" opens the equip art editor, whose Apply hands back the new `equipArt`.
 * o: { scope, get() → draft, set(next), native() → { type, subtype }, openArtEditor(equipArt, apply) }
 */
export function wireEquipConfig(root, { scope, get, set, native, openArtEditor }) {
  const edit = (fn) => { const d = deepClone(get()); fn(d); set(d); };
  const grantsOf = (d) => (d.grants ??= { cells: 0, unlocks: [] });
  const tidyGrants = (d) => { if (d.grants && !d.grants.cells && !d.grants.unlocks?.length) delete d.grants; };

  scope.listen(root, "click", (e) => {
    const b = e.target.closest?.("[data-eqc]");
    if (!b || !root.contains(b)) return;
    const v = b.dataset.value ?? "";
    switch (b.dataset.eqc) {
      case "mode": edit((d) => {
        if (v === "type") delete d.equip;
        else if (v === "off") d.equip = { enabled: false, any: false, types: [] };
        else {
          // Choosing starts from what its type would allow, so nothing changes until the GM picks.
          const t = nativeEquipTypes(native()?.type, native()?.subtype);
          d.equip = { enabled: true, any: t === "any", types: Array.isArray(t) ? [...t] : [] };
        }
      }); break;
      case "any": edit((d) => { if (d.equip) d.equip.any = !d.equip.any; }); break;
      case "type": edit((d) => {
        if (!d.equip?.enabled) return;
        const has = d.equip.types.includes(v);
        d.equip.types = has ? d.equip.types.filter((t) => t !== v) : [...d.equip.types, v];
      }); break;
      case "unlock": edit((d) => {
        const g = grantsOf(d);
        g.unlocks = g.unlocks.includes(v) ? g.unlocks.filter((s) => s !== v) : [...g.unlocks, v];
        tidyGrants(d);
      }); break;
      case "fill": edit((d) => {
        d.equipArt = { ...(d.equipArt ?? {}) };
        if (v) d.equipArt.fill = v; else delete d.equipArt.fill;
        if (!Object.keys(d.equipArt).length) delete d.equipArt;
      }); break;
      case "art": openArtEditor(get().equipArt ?? null, (equipArt) => edit((d) => { if (equipArt) d.equipArt = equipArt; else delete d.equipArt; })); break;
      case "cells": {
        const n = Number(get().grants?.cells ?? 0) + Number(b.dataset.step);
        edit((d) => { grantsOf(d).cells = Math.max(0, Math.min(GRANT_LIMITS.cells, n)); tidyGrants(d); });
        break;
      }
    }
  });
  scope.listen(root, "change", (e) => {
    const input = e.target.closest?.("[data-eqc-cells]");
    if (!input) return;
    const n = Math.max(0, Math.min(GRANT_LIMITS.cells, Math.round(Number(input.value) || 0)));
    edit((d) => { grantsOf(d).cells = n; tidyGrants(d); });
  });
}
