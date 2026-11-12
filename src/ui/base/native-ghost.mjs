/**
 * Physics ghost for Foundry's own item drags (Items sidebar, compendiums, other sheets; owner feedback M4).
 * Foundry drags items with the browser's native drag, which shows a flat drag image and no motion. For Item
 * drags we swap that image for a transparent one and draw our own lifted ghost that trails the pointer on a
 * spring and tilts with speed, the same feel as dragging inside the inventory.
 * A Buxa inventory that receives the drop claims the ghost and flies it into the new tile; any other drop
 * lets it shrink away where it was released. Keyboard events do not fire during a native drag, so there is
 * no turning (R) here. Off with the client setting, or with reduced motion (no tilt, instant follow).
 *
 * o: { env, enabled() → boolean, describe(uuid) → { img, w, h, shape, color } | null }
 */
export function createNativeGhost({ env, enabled, describe }) {
  const doc = env.document;
  const reduced = () => globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
  const blank = new Image();
  blank.src = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
  const CELL = 48;
  let g = null;

  function readDrag(event) {
    try {
      const data = JSON.parse(event.dataTransfer?.getData("text/plain") || "null");
      return data?.type === "Item" && typeof data.uuid === "string" ? data : null;
    } catch {
      return null;
    }
  }

  function begin(event) {
    if (g || !enabled()) return;
    const data = readDrag(event);
    const look = data && describe(data.uuid);
    if (!look) return;
    event.dataTransfer.setDragImage(blank, 0, 0);
    const el = doc.createElement("div");
    el.className = "bxf bxf-inv-ghost bxf-inv-ghost--native";
    el.style.setProperty("--c", look.color);
    const w = look.w * CELL;
    const h = look.h * CELL;
    el.style.width = `${w}px`;
    el.style.height = `${h}px`;
    el.style.transformOrigin = `${CELL / 2}px ${CELL / 2}px`;
    const img = doc.createElement("img");
    img.src = look.img;
    img.alt = "";
    img.style.width = `${w - 10}px`;
    img.style.height = `${h - 10}px`;
    el.append(img);
    doc.body.append(el);
    const p = { x: event.clientX, y: event.clientY };
    g = { el, uuid: data.uuid, w: look.w, h: look.h, shape: look.shape, ptr: p, last: { ...p }, pos: { x: p.x - CELL / 2, y: p.y - CELL / 2 }, angle: 0, scale: 0.9, raf: 0, claimed: null, done: false };
    tick();
  }

  function tick() {
    if (!g || g.done) return;
    const still = reduced();
    const follow = still ? 1 : 0.3;
    g.pos.x += (g.ptr.x - CELL / 2 - g.pos.x) * follow;
    g.pos.y += (g.ptr.y - CELL / 2 - g.pos.y) * follow;
    const vx = g.ptr.x - g.last.x;
    g.last = { ...g.ptr };
    g.angle += ((still ? 0 : Math.max(-20, Math.min(20, vx * 1.6))) - g.angle) * 0.18;
    g.scale += ((still ? 1 : 1.07) - g.scale) * 0.3;
    g.el.style.transform = `translate(${g.pos.x}px, ${g.pos.y}px) rotate(${g.angle}deg) scale(${g.scale})`;
    g.raf = requestAnimationFrame(tick);
  }

  function track(event) {
    // Chromium reports 0,0 on the last drag event of a drag; ignore it.
    if (!g || (event.clientX === 0 && event.clientY === 0)) return;
    g.ptr = { x: event.clientX, y: event.clientY };
  }

  async function animateTo(keyframe, ms) {
    const from = g.el.style.transform;
    await g.el.animate([{ transform: from, opacity: 1 }, keyframe], { duration: reduced() ? 60 : ms, easing: "cubic-bezier(.2,.9,.25,1)", fill: "forwards" })
      .finished.catch(() => {});
  }

  function end() {
    if (!g) return;
    cancelAnimationFrame(g.raf);
    g.el.remove();
    g = null;
  }

  /** Shrink away where it was released (a drop somewhere else, or a cancelled drag). */
  async function vanish() {
    if (!g || g.done) return;
    g.done = true;
    cancelAnimationFrame(g.raf);
    await animateTo({ transform: `translate(${g.pos.x}px, ${g.pos.y + 18}px) rotate(0deg) scale(0.6)`, opacity: 0 }, 220);
    end();
  }

  /**
   * An inventory took this drop. Returns land(tile | rect | null): fly into the new tile (hidden until the
   * ghost arrives), or onto a client rect, or vanish.
   */
  function claim() {
    if (!g) return async () => {};
    g.claimed = true;
    const mine = g;
    return async (target) => {
      if (g !== mine || g.done) return;
      const tile = target instanceof Element ? target : null;
      const r = tile ? tile.getBoundingClientRect() : target;
      if (!r) return vanish();
      g.done = true;
      cancelAnimationFrame(g.raf);
      if (tile) tile.style.visibility = "hidden";
      await animateTo({ transform: `translate(${r.left}px, ${r.top}px) rotate(0deg) scale(1)`, opacity: 1 }, 220);
      if (!reduced()) {
        const at = (s) => `translate(${r.left}px, ${r.top}px) rotate(0deg) scale(${s})`;
        await g.el.animate([{ transform: at("1") }, { transform: at("1.06, 0.9") }, { transform: at("0.97, 1.04") }, { transform: at("1") }],
          { duration: 280, easing: "ease-out", fill: "forwards" }).finished.catch(() => {});
      }
      if (tile) tile.style.visibility = "";
      end();
    };
  }

  /** What is being dragged right now (for the inventory's footprint preview). */
  const current = () => (g && !g.done ? { uuid: g.uuid, shape: g.shape } : null);

  function install() {
    doc.addEventListener("dragstart", begin);
    doc.addEventListener("dragover", track, true);
    doc.addEventListener("drag", track, true);
    // The drop handler may resolve the item asynchronously; give a claim a moment before vanishing.
    const finish = () => {
      const mine = g;
      if (!mine || mine.ending) return;
      mine.ending = true;
      setTimeout(() => { if (g === mine && !mine.claimed) vanish(); }, 250);
      setTimeout(() => { if (g === mine && !mine.done) vanish(); }, 4000);
    };
    doc.addEventListener("dragend", finish);
    // When the dragged element is redrawn during the drag (a list re-rendering), the browser never sends "dragend"
    // (owner 2026-11-12: the ghost stayed stuck). A drop anywhere, or the mouse moving again (it never moves during
    // a native drag), also ends it.
    doc.addEventListener("drop", finish, true);
    doc.addEventListener("pointermove", () => { if (g && !g.done) finish(); }, true);
  }

  return { install, claim, current };
}
