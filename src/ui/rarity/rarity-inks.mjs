import { ANIMATED_RARITIES } from "../../core/rarity.mjs";

const W = 360, H = 46;

/**
 * Letters filled with the material: one strip per rarity, kept as `--bxf-ink-<id>` on the page, for text painted in a
 * rarity's colour (rich-text.css) and the big names. The strip is drawn twice, the second time mirrored, so it can
 * slide forever without a seam. Until they are ready (or with no WebGL2) the CSS falls back to the plain name colour.
 */
export function installInks(env, painter) {
  if (!painter.ok) return;
  const todo = new Set(ANIMATED_RARITIES);
  const step = () => {
    for (const id of todo) {
      const one = env.document.createElement("canvas");
      if (!painter.draw(one, { rarity: id, mode: "ink", w: W, h: H, dpr: 2, zoom: 1.5, art: [W * 0.4, H * 0.5], head: H * 3, t: 9, light: [W * 0.45, H * 0.3] })) continue;
      todo.delete(id);
      const two = env.document.createElement("canvas");
      two.width = one.width * 2; two.height = one.height;
      const c = two.getContext("2d");
      c.drawImage(one, 0, 0); c.translate(two.width, 0); c.scale(-1, 1); c.drawImage(one, 0, 0);
      two.toBlob((blob) => { if (!blob) return; env.document.documentElement.style.setProperty(`--bxf-ink-${id}`, `url("${env.URL.createObjectURL(blob)}")`); });
    }
    if (!todo.size) stop();
  };
  const stop = painter.onReady(step);
  painter.prepare(ANIMATED_RARITIES);
  step();
}
