import { chargeRowEdit } from "./charges-context.mjs";
import { descriptionOf } from "../../core/items/writing.mjs";
import { wireThumbEditor } from "./thumb-editor.mjs";
import { autoLayers, SCENE_DEFAULT } from "../../core/items/looks.mjs";

/**
 * Buttons of the "writing the item" parts of the item configuration (items R65-R68; design m2d/Writing):
 * description pieces and decorations (add, move, remove), the line-style panel (open/close, after-reveal look).
 * Field edits go through the configuration's normal data-path handling.
 *
 * Also the Visuals extras (items R79-R80): stack artwork thresholds, pile layers, the map look, image picking.
 *
 * o: { scope, get() → draft, set(nextDraft), newId(), styleOpen: { get(), set(path|null) }, pickImage?(current) → Promise<string|null>, showAnimated?(on) }
 */
export function wireWritingEditor(root, { scope, get, set, newId, styleOpen, pickImage = null, setItemImage = null, showAnimated = null }) {
  // Board 90 A: the small picture framing lives in Visuals too.
  wireThumbEditor(root, { scope, get, set });
  const move = (list, i, delta) => {
    const j = i + delta;
    if (j < 0 || j >= list.length) return list;
    const next = [...list];
    [next[i], next[j]] = [next[j], next[i]];
    return next;
  };
  const withDescription = (fn) => {
    const draft = get();
    const desc = descriptionOf(draft);
    set({ ...draft, description: fn({ ...desc, pieces: [...desc.pieces] }) });
  };
  const withDecorations = (fn) => set({ ...get(), decorations: fn([...(get().decorations ?? [])]) });

  scope.listen(root, "click", (e) => {
    const b = e.target.closest?.("[data-wr]");
    if (!b || !root.contains(b)) return;
    const i = Number(b.dataset.i);
    switch (b.dataset.wr) {
      case "addPiece":
        return withDescription((d) => ({ ...d, mode: "modular", pieces: [...d.pieces, { id: newId(), text: "", discovery: "revealed", join: "space" }] }));
      case "removePiece":
        return withDescription((d) => ({ ...d, pieces: d.pieces.filter((_, k) => k !== i) }));
      case "movePiece":
        return withDescription((d) => ({ ...d, pieces: move(d.pieces, i, Number(b.dataset.delta)) }));
      case "addDeco": {
        // New decorations start in the neutral colour style (items R94).
        const kind = b.dataset.kind;
        const deco = { id: newId(), kind, place: "beforeDice", color: "neutral" };
        if (kind === "symbols") Object.assign(deco, { glyph: "✦", count: 5 });
        if (kind === "text") deco.text = "…";
        return withDecorations((list) => [...list, deco]);
      }
      case "removeDeco":
        return withDecorations((list) => list.filter((_, k) => k !== i));
      case "moveDeco":
        return withDecorations((list) => move(list, i, Number(b.dataset.delta)));
      case "addOnUse":
        return set({ ...get(), onUse: [...(get().onUse ?? []), { id: newId(), resource: b.dataset.resource ?? "", amount: "+1" }] });
      case "chargeRow":
      case "chargeRowOff":
      case "chargeMax":
        return set(chargeRowEdit(get(), b.dataset, newId));
      case "removeOnUse":
        return set({ ...get(), onUse: (get().onUse ?? []).filter((_, k) => k !== i) });
      case "addStack": {
        const list = get().stackArt ?? [];
        const min = Math.max(4, ...list.map((t) => t.min)) + (list.length ? 5 : 1);
        return set({ ...get(), stackArt: [...list, { min, layers: autoLayers(4) }] });
      }
      case "removeStack":
        return set({ ...get(), stackArt: (get().stackArt ?? []).filter((_, k) => k !== i) });
      case "stackMode": {
        const list = [...(get().stackArt ?? [])];
        const t = list[i];
        list[i] = b.dataset.mode === "pile" ? { min: t.min, layers: t.layers ?? autoLayers(4) } : { min: t.min, img: t.img ?? "" };
        return set({ ...get(), stackArt: list });
      }
      case "stackCount": {
        const list = [...(get().stackArt ?? [])];
        const t = list[i];
        const n = Math.max(2, Math.min(12, (t.layers?.length ?? 4) + Number(b.dataset.delta)));
        const fresh = autoLayers(n);
        list[i] = { ...t, layers: fresh.map((l, k) => t.layers?.[k] ?? l) };
        return set({ ...get(), stackArt: list });
      }
      case "sceneOn":
        return set({ ...get(), scene: get().scene ? undefined : { ...SCENE_DEFAULT, beam: { ...SCENE_DEFAULT.beam }, name: { ...SCENE_DEFAULT.name } } });
      case "sceneReset":
        return set({ ...get(), scene: { ...SCENE_DEFAULT, beam: { ...SCENE_DEFAULT.beam }, name: { ...SCENE_DEFAULT.name } } });
      case "pickImage": {
        if (!pickImage) return undefined;
        const path = b.dataset.path;
        // The item's own picture (not a rule): kept with the name until Save.
        if (path === "itemImg") return pickImage(b.dataset.current ?? "").then((picked) => { if (picked) setItemImage?.(picked); });
        const parts = path.split(".");
        let cur = get();
        for (const p of parts) cur = cur?.[p];
        return pickImage(typeof cur === "string" ? cur : "").then((picked) => {
          if (!picked) return;
          const next = structuredClone(get());
          let node = next;
          for (let k = 0; k < parts.length - 1; k++) node = node[parts[k]];
          node[parts.at(-1)] = picked;
          set(next);
        });
      }
      case "openStyle":
        styleOpen.set(styleOpen.get() === b.dataset.path ? null : b.dataset.path);
        return set(get());
      case "showAnimated":
        return showAnimated?.(b.getAttribute("aria-pressed") !== "true");
      case "closeStyle":
        styleOpen.set(null);
        return set(get());
      case "toggleReveal": {
        const [list, index] = b.dataset.path.split(".");
        const draft = get();
        const rows = [...draft[list]];
        const row = rows[Number(index)];
        const style = { ...(row.style ?? {}) };
        style.reveal = style.reveal ? null : { color: "item" };
        rows[Number(index)] = { ...row, style };
        return set({ ...draft, [list]: rows });
      }
      case "customColor": {
        // "Custom" starts from a gold the GM then changes with the colour picker.
        const draft = get();
        const parts = b.dataset.path.split(".");
        let node = { ...draft };
        const top = node;
        for (let k = 0; k < parts.length - 1; k++) {
          const key = parts[k];
          const child = node[key];
          node[key] = Array.isArray(child) ? [...child] : { ...(child ?? {}) };
          node = node[key];
        }
        const last = parts.at(-1);
        if (!/^#[0-9a-fA-F]{6}$/.test(node[last] ?? "")) node[last] = "#d9b25a";
        return set(top);
      }
      default:
        return undefined;
    }
  });
}
