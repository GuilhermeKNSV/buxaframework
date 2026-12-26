import { resizePose, readPose } from "../../core/summons/pose.mjs";

/**
 * Arranging a picture summon on the map (owner 2026-12-23): select it and its corners resize it, dragging the picture
 * moves it (integrations/summon-pictures), and the bar under it sends it behind or in front, flips it and dismisses it.
 * Shown to its owner and the GM, for one selected picture. deps: { env, map (createSummonPictures), commit, dismiss }
 */
export function createStandBar({ env, map, commit, dismiss }) {
  const doc = env.document;
  const L = (k) => env.game.i18n.localize(k);
  let el = null;
  let token = null;
  let started = false;

  function hide() { el?.remove(); el = null; token = null; }

  function lay() {
    if (!el || !token) return;
    const r = token.destroyed ? null : map.rectOf(token);
    if (!r || !token.visible) { el.hidden = true; return; }
    el.hidden = false;
    const a = env.canvas.clientCoordinatesFromCanvas({ x: r.x, y: r.y });
    const b = env.canvas.clientCoordinatesFromCanvas({ x: r.x + r.w, y: r.y + r.h });
    Object.assign(el.style, { left: `${a.x}px`, top: `${a.y}px`, width: `${b.x - a.x}px`, height: `${b.y - a.y}px` });
    // Under the picture; above it when that would leave the screen.
    el.classList.toggle("is-up", b.y + 48 > env.innerHeight);
  }

  function paint() {
    const pose = map.poseOf(token.document);
    if (!pose) return hide();
    const seg = (behind, key) => `<button type="button" class="bxf-seg__opt${pose.behind === behind ? " is-on" : ""}" data-sb="behind" data-v="${behind}" aria-pressed="${pose.behind === behind}">${L(key)}</button>`;
    el.querySelector(".bxf-standbar__row").innerHTML = `<div class="bxf-seg bxf-seg--sm">${seg(false, "BUXA.Summon.Pose.front")}${seg(true, "BUXA.Summon.Pose.behind")}</div>
<button type="button" class="bxf-standbar__b${pose.flip ? " is-on" : ""}" data-sb="flip" aria-pressed="${pose.flip}">${L("BUXA.Summon.Pose.flip")}</button>
<button type="button" class="bxf-standbar__b is-end" data-sb="dismiss">${L("BUXA.Summon.Dismiss")}</button>`;
    return undefined;
  }

  function open(t) {
    hide();
    token = t;
    el = doc.createElement("div");
    el.className = "bxf bxf-standbar";
    el.innerHTML = `${["nw", "ne", "sw", "se"].map((c) => `<i class="bxf-standbar__c is-${c}" data-corner="${c}"></i>`).join("")}<div class="bxf-standbar__row"></div>`;
    doc.body.append(el);
    el.addEventListener("click", async (e) => {
      const b = e.target.closest?.("[data-sb]");
      if (!b || !token) return;
      const t2 = token;
      const pose = map.poseOf(t2.document);
      if (b.dataset.sb === "dismiss") { hide(); dismiss(t2.document); return; }
      const next = b.dataset.sb === "flip" ? { ...pose, flip: !pose.flip } : { ...pose, behind: b.dataset.v === "true" };
      await commit(t2.document, readPose(next));
      if (el && token === t2) paint();
    });
    el.addEventListener("pointerdown", (e) => {
      const corner = e.target.dataset?.corner;
      if (!corner || e.button !== 0) return;
      e.preventDefault();
      const handle = e.target;
      handle.setPointerCapture(e.pointerId);
      const from = map.poseOf(token.document);
      const host = map.hostOf(token.document);
      const t2 = token;
      const scale = env.canvas.stage.scale.x;
      const drag = (ev) => map.show(t2, resizePose(from, corner, (ev.clientX - e.clientX) / scale, (ev.clientY - e.clientY) / scale, host.getSize().height));
      const done = (save) => () => {
        handle.removeEventListener("pointermove", drag);
        handle.removeEventListener("pointerup", up);
        handle.removeEventListener("pointercancel", off);
        map.keep(t2, save);
      };
      const up = done(true);
      const off = done(false);
      handle.addEventListener("pointermove", drag);
      handle.addEventListener("pointerup", up);
      handle.addEventListener("pointercancel", off);
    });
    paint();
    lay();
  }

  /** The one selected picture this user may arrange, else nothing. */
  function pick() {
    const all = env.canvas?.tokens?.controlled ?? [];
    const one = all.length === 1 && map.isPicture(all[0]) && map.mayPose(all[0]) ? all[0] : null;
    if (one === token && el) return;
    if (one) open(one); else hide();
  }

  function start() {
    if (started) return;
    started = true;
    let soon = 0;
    env.Hooks.on("controlToken", () => { clearTimeout(soon); soon = setTimeout(pick, 0); });
    env.Hooks.on("canvasPan", lay);
    env.Hooks.on("refreshToken", (t) => { if (t === token) lay(); });
    env.Hooks.on("updateToken", (d) => { if (token && d.id === token.id && el) paint(); });
    env.Hooks.on("deleteToken", (d) => { if (d.id === token?.id) hide(); });
    env.Hooks.on("canvasTearDown", hide);
  }

  return { start, hide };
}
