import { resolveRarity } from "../core/rarity.mjs";

/** Rarities made of more than one colour: the heart of their pillar has the second one, or wanders through several. */
const HEART = Object.freeze({ exotic: ["superior"], royal: ["eternal"], hallowed: ["arcane"], void: ["molten"], chaotic: ["chaotic", "superior"], opaline: ["opaline", "arcane", "crystalline", "superior", "gilded"] });

/** The colour at step t of a loop of colours (0xrrggbb), blended between neighbours. */
export function between(list, t) {
  const i = Math.floor(t) % list.length, a = list[i], b = list[(i + 1) % list.length], k = t - Math.floor(t);
  return [16, 8, 0].reduce((n, sh) => n | (Math.round(((a >> sh) & 255) * (1 - k) + ((b >> sh) & 255) * k) << sh), 0);
}

/**
 * Loot beams on the map (owner pick 2026-11-08: design m4/BeamOptions, option A "Pillar").
 * A thin white-hot core inside a coloured glow and a wide faint halo, all fading upward, with a pool of
 * light on the ground that breathes slowly. Drawn with PIXI inside each ground item's container, so beams
 * grow and shrink with zoom. Colour = rarity. Additive blending stands in for the board's "screen".
 * Reduced motion: no flicker or breathing.
 *
 * deps: { env, reduced() }
 */
export function createLootBeams({ env, reduced }) {
  const PIXI = () => env.PIXI;
  let tex = null;
  const colors = new Map();
  const live = new Set();
  let ticking = false;

  /** White textures, tinted per rarity: a soft vertical column that fades upward, and a round pool. */
  function textures() {
    if (tex) return tex;
    const col = env.document.createElement("canvas");
    col.width = 64;
    col.height = 256;
    const c = col.getContext("2d");
    const across = c.createLinearGradient(0, 0, 64, 0);
    across.addColorStop(0, "rgba(255,255,255,0)");
    across.addColorStop(0.5, "rgba(255,255,255,1)");
    across.addColorStop(1, "rgba(255,255,255,0)");
    c.fillStyle = across;
    c.fillRect(0, 0, 64, 256);
    // Full strength over the lower half, fading to nothing at the top.
    c.globalCompositeOperation = "destination-in";
    const up = c.createLinearGradient(0, 256, 0, 0);
    // The foot fades in over the bottom few pixels so it melts into the pool instead of ending in an edge.
    up.addColorStop(0, "rgba(0,0,0,0)");
    up.addColorStop(0.05, "rgba(0,0,0,1)");
    up.addColorStop(0.5, "rgba(0,0,0,1)");
    up.addColorStop(1, "rgba(0,0,0,0)");
    c.fillStyle = up;
    c.fillRect(0, 0, 64, 256);
    const pool = env.document.createElement("canvas");
    pool.width = 64;
    pool.height = 64;
    const p = pool.getContext("2d");
    const round = p.createRadialGradient(32, 32, 0, 32, 32, 32);
    round.addColorStop(0, "rgba(255,255,255,1)");
    round.addColorStop(0.7, "rgba(255,255,255,0.25)");
    round.addColorStop(1, "rgba(255,255,255,0)");
    p.fillStyle = round;
    p.fillRect(0, 0, 64, 64);
    tex = { column: PIXI().Texture.from(col), pool: PIXI().Texture.from(pool) };
    return tex;
  }

  /** Rarity colour from the design tokens (scoped to .bxf), as a PIXI number. */
  function colorOf(rarity) {
    const id = resolveRarity(rarity).id;
    if (colors.has(id)) return colors.get(id);
    const probe = env.document.createElement("div");
    probe.className = "bxf";
    probe.style.display = "none";
    env.document.body.append(probe);
    const css = env.getComputedStyle(probe).getPropertyValue(`--bxf-rarity-${id}`).trim() || "#9098a6";
    probe.remove();
    let n = 0x9098a6;
    try { n = new (PIXI().Color)(css).toNumber(); } catch { /* keep grey */ }
    colors.set(id, n);
    return n;
  }

  const ADD = () => PIXI().BLEND_MODES.ADD;

  /**
   * Build a beam for one ground item. `size` is the item's square in canvas units, `grid` one square,
   * `height` in squares. Returns a container placed with its foot at the item's resting point.
   */
  function make({ rarity, size, grid, height, strength = 1 }) {
    const k = Math.max(0, Math.min(1, strength)); // world rarity look: beam opacity per rarity
    const P = PIXI();
    const t = textures();
    const color = colorOf(rarity);
    const h = height * grid;
    const beam = new P.Container();
    beam.eventMode = "none";
    const column = (w, tint, alpha) => {
      const s = new P.Sprite(t.column);
      s.anchor.set(0.5, 1);
      s.width = w;
      s.height = h;
      s.tint = tint;
      s.alpha = alpha;
      s.blendMode = ADD();
      return s;
    };
    const halo = column(grid * 2.6, color, 0.22 * k);
    const heart = (HEART[rarity] ?? [rarity]).map(colorOf);
    const glow = column(grid * 0.75, heart[0], 0.75 * k);
    const core = column(Math.max(2, grid * 0.07), 0xffffff, 0.9 * k);
    const pool = new P.Sprite(t.pool);
    pool.anchor.set(0.5, 0.5);
    pool.width = grid * 1.7;
    pool.height = grid * 0.62;
    pool.tint = color;
    pool.alpha = 0.85 * k;
    pool.blendMode = ADD();
    // The pillar rises from the pool on the ground, behind the item's picture (owner 2026-11-12); the item sprite is
    // drawn above the beam (loot-canvas adds the beam first), so a transparent PNG shows the beam only around it.
    beam.addChild(pool, halo, glow, core);
    beam.position.set(size / 2, size * 0.86);
    const entry = { beam, heart, glow, core, pool, k, w: pool.width, ph: pool.height, seed: Math.random() * 10 };
    beam.on?.("destroyed", () => live.delete(entry));
    live.add(entry);
    animate();
    return beam;
  }

  /** One ticker for every beam: a slow 2.4 s flicker and breathing pool. */
  function animate() {
    if (ticking || !env.canvas?.app) return;
    ticking = true;
    const ticker = env.canvas.app.ticker;
    const fn = () => {
      if (!live.size) { ticker.remove(fn); ticking = false; return; }
      if (reduced()) return;
      const now = performance.now() / 1000;
      for (const e of live) {
        if (e.beam.destroyed) { live.delete(e); continue; }
        if (e.heart.length > 1) e.glow.tint = between(e.heart, (now + e.seed) / 1.6);
        const wave = (Math.sin(((now + e.seed) / 2.4) * Math.PI * 2) + 1) / 2;
        e.glow.alpha = (0.68 + wave * 0.12) * e.k;
        e.core.alpha = (0.85 + wave * 0.1) * e.k;
        e.pool.alpha = (0.7 + wave * 0.25) * e.k;
        e.pool.width = e.w * (1 + wave * 0.12);
        e.pool.height = e.ph * (1 + wave * 0.12);
      }
    };
    ticker.add(fn);
  }

  return { make, colorOf };
}
