/**
 * The "My settings" button (board 46 A): always on screen, just above Foundry's players list (V14: `aside#players`
 * in `#ui-left-column-1`, templates/views/game.hbs). It follows the list (moved, collapsed, resized) and opens the
 * player's own settings window. Fixed position: Foundry's layout is never touched.
 * deps: { env, open() → opens My settings, label }
 */
export function installMyButton({ env, open, label }) {
  const doc = env.document;
  const btn = doc.createElement("button");
  btn.type = "button";
  btn.className = "bxf bxf-my-btn";
  btn.innerHTML = '<i class="fa-solid fa-user-gear" inert></i><span></span>';
  btn.querySelector("span").textContent = label;
  btn.addEventListener("click", () => open());
  doc.body.append(btn);

  let watched = null;
  const ro = env.ResizeObserver ? new env.ResizeObserver(() => place()) : null;
  function place() {
    const list = doc.getElementById("players");
    if (!list) { btn.hidden = true; return; }
    if (list !== watched) { ro?.disconnect(); ro?.observe(list); watched = list; }
    const r = list.getBoundingClientRect();
    btn.hidden = !r.width;
    btn.style.left = `${Math.round(r.left)}px`;
    btn.style.top = `${Math.round(r.top - 30 - 8)}px`;
  }
  env.Hooks.on("renderPlayers", () => env.requestAnimationFrame(place));
  env.addEventListener?.("resize", place);
  env.requestAnimationFrame(place);
  return { place, element: btn };
}
