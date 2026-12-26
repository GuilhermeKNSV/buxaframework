import { poseRect, movePose, resizePose, readPose } from "../../core/summons/pose.mjs";

/**
 * How a picture summon stands on its summoner's token, arranged by hand in the Summon settings (owner 2026-12-23): the
 * summoner's square in the middle, the picture dragged around it and resized by its corners, as on the map.
 * The stage is `[data-stage]`, the picture `[data-stage-pic]`, its corners `[data-corner]`.
 */
export const STAGE_HOST = 64;
const HOST = { x: -STAGE_HOST / 2, y: -STAGE_HOST / 2, w: STAGE_HOST, h: STAGE_HOST };
const place = (pose) => { const r = poseRect(pose, HOST); return `left:calc(50% + ${r.x}px);top:calc(50% + ${r.y}px);width:${r.w}px;height:${r.h}px`; };

/** What the template draws. → { style, behind, flip, alpha (percent), src } */
export const stageView = (setup, src) => ({ style: place(setup.pose), behind: setup.pose.behind, flip: setup.pose.flip, alpha: Math.round(setup.pose.alpha * 100), src });

/** Wires every stage under root. pose(): the pose now; save(pose): when it is let go. */
export function wireStage(scope, root, { pose, save }) {
  // The picture's own shape: known once it loaded, before anyone drags it.
  scope.listen(root, "load", (e) => {
    const img = e.target;
    if (!img.matches?.("[data-stage-pic] img") || !img.naturalWidth) return;
    const next = readPose({ ...pose(), ratio: img.naturalWidth / img.naturalHeight });
    img.closest("[data-stage-pic]").style.cssText = place(next);
  }, { capture: true });

  scope.listen(root, "pointerdown", (e) => {
    const pic = e.button === 0 ? e.target.closest?.("[data-stage-pic]") : null;
    if (!pic) return;
    e.preventDefault();
    const img = pic.querySelector("img");
    const from = img.naturalWidth ? readPose({ ...pose(), ratio: img.naturalWidth / img.naturalHeight }) : pose();
    const corner = e.target.dataset.corner;
    let now = from;
    pic.setPointerCapture(e.pointerId);
    const move = (ev) => {
      const dx = ev.clientX - e.clientX;
      const dy = ev.clientY - e.clientY;
      now = corner ? resizePose(from, corner, dx, dy, STAGE_HOST) : movePose(from, dx, dy, STAGE_HOST);
      pic.style.cssText = place(now);
    };
    const end = (ev) => {
      pic.removeEventListener("pointermove", move);
      pic.removeEventListener("pointerup", end);
      pic.removeEventListener("pointercancel", end);
      if (ev.type === "pointercancel") pic.style.cssText = place(from);
      else if (now !== from) save(now);
    };
    pic.addEventListener("pointermove", move);
    pic.addEventListener("pointerup", end);
    pic.addEventListener("pointercancel", end);
  });
}
