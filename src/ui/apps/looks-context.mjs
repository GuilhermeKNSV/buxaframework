import { sceneLookOf, layerStyle } from "../../core/items/looks.mjs";

/**
 * Visuals group extras (items R79-R80; design m2d/Visuals). Pure.
 * Stack artwork thresholds (image or a pile of copies with per-layer numbers) and the item's look on the map,
 * each with a small preview drawn from the same numbers the tiles and the map use.
 */
export function buildLooksView({ draft, img, localize: L, format: F }) {
  const stack = (draft.stackArt ?? []).map((t, i) => {
    const pile = Array.isArray(t.layers);
    return {
      i, path: `stackArt.${i}`, min: t.min, isPile: pile, img: t.img ?? "",
      label: F("BUXA.Looks.From", { n: t.min }),
      modes: [
        { value: "image", label: L("BUXA.Looks.Mode.image"), selected: !pile },
        { value: "pile", label: L("BUXA.Looks.Mode.pile"), selected: pile }
      ],
      count: pile ? t.layers.length : 0,
      layers: pile ? t.layers.map((l, k) => ({ k, path: `stackArt.${i}.layers.${k}`, ...l, number: k + 1 })) : [],
      preview: pile ? t.layers.map((l) => ({ src: img, style: layerStyle(l) })) : [{ src: t.img || img, style: layerStyle({ x: 0, y: 0, size: 90, rot: 0, opacity: 100 }) }]
    };
  });
  const on = Boolean(draft.scene);
  const s = sceneLookOf(draft);
  return {
    stack,
    scene: {
      on, ...s,
      previewImg: s.img || img,
      // Preview map 200×170 with a 60 px item square centred at (100, 110), the same placement maths as the map.
      // The item sits right of a one-square token (the map grid here is 40 px a square) so its size reads at a glance.
      artStyle: `width: ${48 * s.scale / 100}px; height: ${48 * s.scale / 100}px; left: 120px; top: 110px; transform: translate(-50%, -50%) rotate(${s.rot}deg); opacity: ${s.opacity / 100}`,
      beamStyle: `left: ${120 + 0.6 * s.beam.x}px; top: ${110 + 21.6 + 0.6 * s.beam.y}px; transform: translate(-50%, -100%) scale(${s.beam.scale / 100})`,
      nameStyle: `left: ${120 + 0.6 * s.name.x}px; top: ${110 - 22.8 + 0.6 * s.name.y}px; transform: translate(-50%, -100%) scale(${s.name.scale / 100})`
    }
  };
}
