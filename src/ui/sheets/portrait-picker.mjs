import { fillSlots, swapSlots, wirePictureSlots } from "../base/picture-slots.mjs";

/**
 * Character images window (sheets R43; owner 2026-11-14): full body, token and showcase. Browse opens the Image Library
 * in the folder used last; Ctrl + click there picks several pictures, which fill the slots in order; dragging a
 * picture onto another slot swaps the two (they fly across). Nothing is saved until "Save images".
 * deps: { root (the dialog), pickImage, onConfig(showcasePath) (Config showcase), reduced() }
 */
export function wirePortraitPicker(root, { pickImage, onConfig = null, reduced = () => false }) {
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
