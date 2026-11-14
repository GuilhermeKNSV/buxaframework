const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** How long the showcase stays on screen (ms), then it slides away. Reduced motion: a short fade. */
export const SHOWCASE_MS = 3200;
export const SHOWCASE_REDUCED_MS = 1800;

// A fat dry brush stroke: a point on the left, wide with a ragged, splashed end on the right (viewBox 1000 × 300).
const INK = "M0 214C120 150 270 112 430 92L838 62l42-22 8 26 48-12-16 30 42 8-28 22 36 22-40 8 26 28-46-2 18 32-48-14 4 32-40-22-10 26-30-26"
  + "L430 266C270 272 120 262 0 214z";

/**
 * Boss showcase (owner 2026-11-14, reference: a fighting-game "new challenger" splash, without the background):
 * the boss's showcase picture big on the left, a dark ink stroke behind, the name in huge chrome letters and a gold
 * subtitle, light streaks across. Over the map; the map stays visible. s: { name, subtitle, img }
 */
export function showcaseHtml(s) {
  return `<div class="bxf-show__streaks"><i></i><i></i><i></i></div>
    <svg class="bxf-show__ink" viewBox="0 0 1000 300" preserveAspectRatio="none" aria-hidden="true"><path d="${INK}"/></svg>
    ${s.img ? `<img class="bxf-show__fig" src="${esc(s.img)}" alt="" draggable="false">` : ""}
    <div class="bxf-show__text"><b class="bxf-show__name">${esc(s.name)}</b>${s.subtitle ? `<span class="bxf-show__sub">${esc(s.subtitle)}</span>` : ""}</div>`;
}

/** Long names shrink until they fit in 60 % of the screen width. */
export function fitName(root, win) {
  const n = root.querySelector(".bxf-show__name");
  const max = win.innerWidth * 0.6;
  if (!n || n.scrollWidth <= max) return;
  n.style.fontSize = `${Math.floor(parseFloat(win.getComputedStyle(n).fontSize) * (max / n.scrollWidth))}px`;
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
  return new Promise((resolve) => {
    let done = false;
    const end = () => {
      if (done) return;
      done = true;
      doc.removeEventListener("keydown", key, true);
      root.classList.add("is-out");
      env.setTimeout(() => { root.remove(); resolve(); }, s.reduced ? 200 : 420);
    };
    const key = (e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); end(); } };
    root.addEventListener("pointerdown", end);
    doc.addEventListener("keydown", key, true);
    env.setTimeout(end, s.reduced ? SHOWCASE_REDUCED_MS : SHOWCASE_MS);
  });
}
