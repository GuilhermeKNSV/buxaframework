import { MODULE_ID } from "../../data/module.mjs";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** How long the showcase stays on screen (ms), then it slides away. Reduced motion: a short fade. */
export const SHOWCASE_MS = 3400;
export const SHOWCASE_REDUCED_MS = 1800;
/** The painted brush stroke behind the name (made in Figma for Buxa, black ink on transparent). */
export const INK_SRC = `modules/${MODULE_ID}/assets/showcase/ink.webp`;

/**
 * Boss showcase v2 (owner 2026-11-14, reference: a fighting-game "new challenger" splash, without the background).
 * Layers, back to front (owner 2026-11-14): light burst, ink stroke, the boss's showcase picture, the name. The name
 * plate (painted ink stroke, extruded chrome name, gold subtitle; split in two layers around the picture) tilted in 3D, swinging in from the side and landing with a jolt; sparks drawn on a canvas.
 * The map stays visible. s: { name, subtitle, img, ink?, fit?: { x, y, scale, rot } (looks FIT_LIMITS) }
 */
export function showcaseHtml(s) {
  const name = esc(s.name);
  return `<div class="bxf-show__stage">
      <div class="bxf-show__burst"><i class="bxf-show__rays"></i><i class="bxf-show__glow"></i></div>
      <div class="bxf-show__plate is-back">
        <img class="bxf-show__ink" src="${esc(s.ink ?? INK_SRC)}" alt="" draggable="false">
        <div class="bxf-show__streaks"><i></i><i></i><i></i></div>
      </div>
      <div class="bxf-show__figbox" style="${fitStyle(s.fit)}">${s.img ? `<img class="bxf-show__fig" src="${esc(s.img)}" alt="" draggable="false">` : ""}</div>
      <div class="bxf-show__plate is-front">
        <div class="bxf-show__text">
          <b class="bxf-show__name" data-t="${name}"><span>${name}</span></b>
          ${s.subtitle ? `<span class="bxf-show__sub" data-t="${esc(s.subtitle)}"><span>${esc(s.subtitle)}</span></span>` : ""}
        </div>
      </div>
    </div>
    <canvas class="bxf-show__sparks"></canvas>`;
}

/** The placement as CSS variables on the picture's box. */
export function fitStyle(fit) {
  const f = fit ?? {};
  const n = (v, d) => (typeof v === "number" && Number.isFinite(v) ? v : d);
  return `--fx: ${n(f.x, 0)}; --fy: ${n(f.y, 0)}; --fs: ${n(f.scale, 100) / 100}; --fr: ${n(f.rot, 0)}`;
}

/** Hold every animation in `root` at `ms` (the Config showcase editor shows the moment after the entrance). */
export function freeze(root, ms = 1500) {
  for (const a of root.getAnimations?.({ subtree: true }) ?? []) { a.pause(); a.currentTime = ms; }
}

/** Long names shrink until they fit in 56 % of the showcase's width. */
export function fitName(root, win) {
  const n = root.querySelector(".bxf-show__name");
  const max = (root.clientWidth || win.innerWidth) * 0.56;
  if (!n || n.scrollWidth <= max) return;
  n.style.fontSize = `${Math.floor(parseFloat(win.getComputedStyle(n).fontSize) * (max / n.scrollWidth))}px`;
}

/**
 * Sparks: gold and white specks blown from the boss across the name, plus a burst when the name lands (at `hitAt` ms).
 * Plain 2D canvas, no library. → stop()
 */
export function sparks(canvas, win, { hitAt = 560, rand = Math.random } = {}) {
  const ctx = canvas?.getContext?.("2d");
  if (!ctx) return () => {};
  const W = (canvas.width = win.innerWidth);
  const H = (canvas.height = win.innerHeight);
  const list = [];
  const add = (n, x, y, spread, speed) => {
    for (let i = 0; i < n; i++) {
      const a = (rand() - 0.5) * spread;
      const v = speed * (0.4 + rand());
      list.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - rand() * 1.2, life: 0, max: 50 + rand() * 70, r: 0.8 + rand() * 2.2, gold: rand() < 0.7 });
    }
  };
  const now = () => win.performance?.now?.() ?? Date.now();
  const t0 = now();
  let hit = false;
  let raf = 0;
  const step = () => {
    const t = now() - t0;
    if (t < 2600 && rand() < 0.7) add(2, W * 0.18, H * (0.35 + rand() * 0.4), 0.9, 6);
    if (!hit && t >= hitAt) { hit = true; add(70, W * 0.42, H * 0.5, Math.PI * 2, 9); }
    ctx.clearRect(0, 0, W, H);
    ctx.globalCompositeOperation = "lighter";
    for (let i = list.length - 1; i >= 0; i--) {
      const p = list[i];
      p.life++; p.x += p.vx; p.y += p.vy; p.vx *= 0.985; p.vy = p.vy * 0.985 + 0.03;
      if (p.life > p.max) { list.splice(i, 1); continue; }
      ctx.globalAlpha = Math.max(0, 1 - p.life / p.max);
      ctx.fillStyle = p.gold ? "rgb(255, 214, 120)" : "rgb(255, 255, 255)";
      ctx.fillRect(p.x, p.y, p.r * 2.4, p.r);
    }
    raf = win.requestAnimationFrame(step);
  };
  raf = win.requestAnimationFrame(step);
  return () => win.cancelAnimationFrame(raf);
}

/**
 * Play it once on this client. Any click or Esc skips it. → Promise that settles when it is gone.
 * deps: { env } · s: { name, subtitle, img, reduced }
 */
export function playShowcase({ env }, s) {
  const doc = env.document;
  const root = doc.createElement("div");
  root.className = `bxf bxf-show${s.reduced ? " is-reduced" : ""}`;
  root.setAttribute("role", "presentation");
  root.innerHTML = showcaseHtml(s);
  doc.body.append(root);
  fitName(root, env);
  const stop = s.reduced ? () => {} : sparks(root.querySelector(".bxf-show__sparks"), env);
  return new Promise((resolve) => {
    let done = false;
    const end = () => {
      if (done) return;
      done = true;
      doc.removeEventListener("keydown", key, true);
      root.classList.add("is-out");
      env.setTimeout(() => { stop(); root.remove(); resolve(); }, s.reduced ? 200 : 460);
    };
    const key = (e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); end(); } };
    root.addEventListener("pointerdown", end);
    doc.addEventListener("keydown", key, true);
    env.setTimeout(end, s.reduced ? SHOWCASE_REDUCED_MS : SHOWCASE_MS);
  });
}
