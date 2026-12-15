import { fillSlots, swapSlots, wirePictureSlots } from "../base/picture-slots.mjs";

/**
 * Character images window (sheets R43; owner 2026-11-14): full body, token and showcase. Browse opens the Image Library
 * in the folder used last; Ctrl + click there picks several pictures, which fill the slots in order; dragging a
 * picture onto another slot swaps the two (they fly across). Nothing is saved until "Save images".
 * Owner 2026-12-12: clicking the token (or "Edit token") opens the token stamper with the picture it is made from.
 * deps: { root (the dialog), pickImage, onConfig(showcasePath) (Config showcase), onStamp(src, done(tokenPath)),
 *        sourceOf(values) → the picture the token is made from, reduced() }
 */
export function wirePortraitPicker(root, { pickImage, onConfig = null, onStamp = null, sourceOf = (v) => v.body, reduced = () => false }) {
  const keys = [...root.querySelectorAll("[data-bxf-path]")].map((i) => i.dataset.bxfPath);
  const input = (k) => root.querySelector(`[data-bxf-path="${k}"]`);
  const values = () => Object.fromEntries(keys.map((k) => [k, input(k).value]));
  const set = (k, path) => {
    input(k).value = path;
    const img = root.querySelector(`[data-bxf-preview="${k}"]`);
    img.src = path;
    img.hidden = !path;
  };

  root.addEventListener("click", (ev) => {
    if (ev.target.closest?.("[data-bxf-showcase]")) return onConfig?.(input("show")?.value.trim() ?? "");
    if (onStamp && ev.target.closest?.("[data-bxf-stamp]")) return onStamp(sourceOf(values()).trim(), (path) => set("token", path));
    const key = ev.target.closest?.("[data-bxf-browse]")?.dataset.bxfBrowse;
    if (!key) return;
    pickImage({ current: input(key).value, allowNone: key === "show", last: true, multi: keys.length }).then((path) => {
      if (Array.isArray(path)) {
        if (path.length === 1) return set(key, path[0]);
        for (const [k, p] of Object.entries(fillSlots(keys, path))) set(k, p);
        return;
      }
      if (path === null || (!path && key !== "show")) return;
      set(key, path);
    });
  });

  wirePictureSlots({
    root, slot: "[data-slot]", reduced,
    picture: (el) => el.querySelector("[data-bxf-preview]:not([hidden])"),
    frame: (el) => el.querySelector(".bxf-pick__img"),
    onSwap: (a, b) => { const next = swapSlots(values(), a, b); set(a, next[a]); set(b, next[b]); }
  });
}

/**
 * Custom tracker (owner 2026-12-14): the switch shows the tracker picture and its framing; turning it on with no
 * picture yet opens the library. Kept in the dialog's hidden inputs until "Save images".
 */
export function wireTrackerPick(root, { pickImage, wireThumbEditor }) {
  const q = (s) => root.querySelector(s);
  const on = q("[data-bxf-trk-on]");
  if (!on) return;
  const setImg = (path) => {
    q("[data-bxf-trk-img]").value = path;
    if (path) q("[data-bxf-trk-preview]").src = path;
  };
  const browse = () => pickImage({ current: q("[data-bxf-trk-img]").value, last: true }).then((path) => {
    if (typeof path === "string" && path) setImg(path);
    if (!q("[data-bxf-trk-img]").value) { on.checked = false; q("[data-bxf-trk]").hidden = true; }
  });
  on.addEventListener("change", () => {
    q("[data-bxf-trk]").hidden = !on.checked;
    if (on.checked && !q("[data-bxf-trk-img]").value) browse();
  });
  root.addEventListener("click", (e) => { if (e.target.closest?.("[data-bxf-trk-browse]")) browse(); });
  const fit = q("[data-bxf-trk-fit]");
  wireThumbEditor(root, {
    scope: { listen: (t, type, fn, o) => t.addEventListener(type, fn, o) },
    get: () => { try { return { thumb: JSON.parse(fit.value || "null") ?? undefined }; } catch { return {}; } },
    set: (next) => { fit.value = next.thumb ? JSON.stringify(next.thumb) : ""; }
  });
}
