/**
 * Drawing a roleplay stage (board 103): the same markup in the scene editor and the live view. DOM only.
 * A stage box holds a background (the map shows through, dimmed, or a picture) and the placed elements in layer order.
 * Element box: left = x % (its centre), bottom = y %, height = h % of the stage; the picture keeps its own shape.
 */
export const escHtml = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const esc = escHtml;
const url = (p) => `url("${String(p).replace(/["\\]/g, "\\$&")}")`;

/**
 * scene: a stage scene · o: { pictureOf(el) → path, nameOf(el) → text, live?: { voice, lit, off }, editing?, selected? }
 * → html of one scene layer
 */
export function sceneHtml(scene, o) {
  const live = o.live ?? null;
  const bg = scene.bg.mode === "image" && scene.bg.img
    ? `<div class="bxf-stage__bg is-image" style="background-image:${esc(url(scene.bg.img))}"></div>`
    : '<div class="bxf-stage__bg is-map"></div>';
  const dim = `<div class="bxf-stage__dim" style="opacity:${scene.bg.dim / 100}"></div>`;
  const els = scene.els.map((e, i) => {
    const off = live?.off?.includes(e.id);
    // The GM still sees a character hidden live (faded), to bring it back; players don't.
    if (e.hidden && !o.editing) return "";
    if (off && !o.editing && !o.showOff) return "";
    const actor = e.kind === "actor";
    const gray = live?.voice && actor && live.lit !== e.id;
    const lit = live?.voice && actor && live.lit === e.id;
    const cls = ["bxf-stage__el", `is-${e.kind}`, gray ? "is-gray" : "", lit ? "is-lit" : "", e.hidden || off ? "is-hidden" : "", off ? "is-off" : "", o.selected === e.id ? "is-sel" : ""].filter(Boolean).join(" ");
    const name = e.showName ? `<span class="bxf-stage__name">${esc(o.nameOf(e))}</span>` : "";
    const img = o.pictureOf(e);
    return `<div class="${cls}" data-stage-el="${e.id}" data-enter="${e.enter}" style="left:${e.x}%;bottom:${e.y}%;height:${e.h}%;z-index:${i + 1}">`
      + `${img ? `<img src="${esc(img)}" alt="" draggable="false"${e.flip ? ' class="is-flip"' : ""}>` : `<span class="bxf-stage__noimg">?</span>`}${name}`
      + `${o.editing ? '<i class="bxf-stage__grip" data-stage-grip></i>' : ""}</div>`;
  }).join("");
  return `<div class="bxf-stage__scene" data-stage-scene="${scene.id}">${bg}${dim}<div class="bxf-stage__els">${els}</div></div>`;
}

// ── Motion ────────────────────────────────────────────────────────────────────────────────────
const OUT = { left: "translateX(-120vw)", right: "translateX(120vw)", bottom: "translateY(110%)" };
const ease = "cubic-bezier(.2,.8,.2,1)";

/** The transition of one scene layer coming in (and the old one going out). dir: 1 forward, -1 back. → Animation[] */
export function playChange(oldLayer, newLayer, { style, dur }, dir = 1, reduced = false) {
  const ms = Math.round((reduced ? Math.min(dur, 0.3) : dur) * 1000);
  const s = reduced && style !== "none" ? "fade" : style;
  if (!ms || s === "none") { oldLayer?.remove(); return []; }
  const anims = [];
  const done = (a) => { anims.push(a); return a; };
  if (s === "slide") {
    const w = dir === -1 ? "-100%" : "100%";
    done(newLayer.animate([{ transform: `translateX(${w})` }, { transform: "none" }], { duration: ms, easing: ease }));
    if (oldLayer) done(oldLayer.animate([{ transform: "none" }, { transform: `translateX(${dir === -1 ? "100%" : "-100%"})` }], { duration: ms, easing: ease, fill: "forwards" }));
  } else if (s === "fade" && oldLayer) {
    // Fade: the old scene goes dark, then the new one comes up.
    done(oldLayer.animate([{ opacity: 1 }, { opacity: 0 }], { duration: ms / 2, fill: "forwards" }));
    done(newLayer.animate([{ opacity: 0 }, { opacity: 0, offset: 0.5 }, { opacity: 1 }], { duration: ms }));
  } else {
    done(newLayer.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ms }));
    if (oldLayer) done(oldLayer.animate([{ opacity: 1 }, { opacity: 0 }], { duration: ms, fill: "forwards" }));
  }
  Promise.all(anims.map((a) => a.finished.catch(() => null))).then(() => oldLayer?.remove());
  return anims;
}

/** Characters (and images set to enter) slide in from their edge, one after another. → Animation[] */
export function playEntrances(layer, { dur, stagger }, delay = 0, reduced = false) {
  const els = [...layer.querySelectorAll("[data-stage-el]")].filter((el) => el.dataset.enter !== "none");
  return els.map((el, i) => {
    const from = reduced ? null : OUT[el.dataset.enter];
    const kf = from ? [{ transform: from, opacity: 1 }, { transform: "none", opacity: 1 }] : [{ opacity: 0 }, { opacity: 1 }];
    return el.animate(kf, { duration: Math.round((reduced ? 0.25 : dur) * 1000), delay: Math.round((delay + (reduced ? 0 : i * stagger)) * 1000), easing: ease, fill: "backwards" });
  });
}

/** Skip: every running stage animation ends where it was going. */
export function finishAll(root) {
  for (const a of root?.getAnimations?.({ subtree: true }) ?? []) { try { a.finish(); } catch { a.cancel(); } }
}
