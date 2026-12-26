/**
 * Keeps the hotbar clear of the chat (owner 2026-11-14): between the players list on the left and the sidebar (or,
 * with the sidebar closed, the chat box Foundry moves onto the map) on the right. It stays in the middle of the
 * screen when it fits there; else it slides over; only if the free space is still too small does it shrink.
 */

/**
 * width: the bar's width at its normal size (px, already times the player's hotbar size) · screen: window width
 * left / right: the free space (px) · margin: gap kept on each side → { x: centre (px), fit: extra scale ≤ 1 }
 */
export function fitBar({ width, screen, left, right, margin = 12 }) {
  const lo = left + margin;
  const hi = right - margin;
  const room = Math.max(0, hi - lo);
  if (width <= 0 || room <= 0) return { x: screen / 2, fit: 1 };
  if (width > room) return { x: lo + room / 2, fit: Math.max(0.5, room / width) };
  const half = width / 2;
  const x = Math.min(hi - half, Math.max(lo + half, screen / 2));
  return { x, fit: 1 };
}

/** Measures the page and sets the bar's place (CSS variables on #bxf-hotbar). deps: { env } → { schedule() } */
export function installHotbarFit({ env }) {
  const doc = env.document;
  let frame = 0;
  let watched = null;
  const visible = (el) => { if (!el || el.hidden) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && env.getComputedStyle(el).visibility !== "hidden"; };

  function measure() {
    frame = 0;
    const root = doc.getElementById("bxf-hotbar");
    if (!root || root.hidden) return;
    if (watched !== root && env.ResizeObserver) { new env.ResizeObserver(schedule).observe(root); watched = root; }
    const screen = env.innerWidth;
    const low = env.innerHeight - 200;
    let right = screen;
    // The sidebar, and the chat box when Foundry shows it on the map (sidebar closed).
    for (const sel of ["#sidebar", "#chat-notifications #chat-message", "#chat-notifications .chat-form"]) {
      const el = doc.querySelector(sel);
      if (!visible(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.bottom > low) right = Math.min(right, r.left);
    }
    let left = 0;
    const players = doc.getElementById("players");
    if (visible(players)) { const r = players.getBoundingClientRect(); if (r.bottom > low) left = Math.max(left, r.right); }
    const scale = parseFloat(env.getComputedStyle(root).getPropertyValue("--bxf-hb-scale")) || 1;
    const { x, fit } = fitBar({ width: root.offsetWidth * scale, screen, left, right });
    root.style.setProperty("--bxf-hb-x", `${Math.round(x)}px`);
    root.style.setProperty("--bxf-hb-fit", String(Math.round(fit * 1000) / 1000));
  }

  function schedule() { if (!frame) frame = env.requestAnimationFrame(measure); }

  env.addEventListener("resize", schedule);
  for (const h of ["collapseSidebar", "renderChatInput", "renderPlayers", "renderSidebar", "changeSidebarTab"]) env.Hooks.on(h, () => { env.setTimeout(schedule, 50); env.setTimeout(schedule, 500); }); // the second once the sidebar has finished sliding
  env.Hooks.once("ready", () => env.setTimeout(schedule, 200));
  return { schedule };
}
