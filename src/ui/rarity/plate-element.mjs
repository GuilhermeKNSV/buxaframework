import { plateSvg } from "./plates.mjs";
import { isSquarePicture } from "./tile-art.mjs";

/**
 * <bxf-plate r="epic">: the ground of the item sheet's stage. It draws the plate of a solid rarity, and it looks at the
 * picture beside it: one with a filled square background covers the stage's side (is-fill), a cut-out stands on it.
 * A template only names the rarity, so the same markup works in a sheet, in Configure's preview and in chat.
 */
export function fitArt(box, doc) {
  const img = box?.querySelector("img");
  if (!img || box.classList.contains("is-framed") || img.classList.contains("bxf-plain-icon")) return;
  const go = () => { const v = isSquarePicture(img, doc); if (v !== null) box.classList.toggle("is-fill", v); };
  if (img.complete && img.naturalWidth) go(); else img.addEventListener("load", go, { once: true });
}

export function installPlates(env = window) {
  if (env.customElements.get("bxf-plate")) return;
  env.customElements.define("bxf-plate", class extends env.HTMLElement {
    static observedAttributes = ["r"];
    connectedCallback() { this.draw(); fitArt(this.parentElement?.querySelector(".bxf-card__art"), env.document); }
    attributeChangedCallback() { if (this.isConnected) this.draw(); }
    draw() { this.innerHTML = plateSvg(this.getAttribute("r")); }
  });
}
