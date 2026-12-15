/**
 * A "Buxa Settings" button in Foundry's Settings sidebar, right under Game Settings (owner 2026-12-12). Everyone gets
 * it: players see their own Buxa settings in the window. Foundry redraws the tab often; the button is added once per
 * drawing. Call from the renderSettings hook: (app, element).
 */
export function addSettingsButton(element, { label, open }) {
  const root = element instanceof HTMLElement ? element : element?.[0];
  const anchor = root?.querySelector('button[data-action="openApp"][data-app="configure"]');
  if (!anchor || root.querySelector("[data-bxf-settings-button]")) return;
  const btn = root.ownerDocument.createElement("button");
  btn.type = "button";
  btn.dataset.bxfSettingsButton = "";
  btn.innerHTML = `<i class="fa-solid fa-gear" inert></i> `;
  btn.append(root.ownerDocument.createTextNode(label));
  btn.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); open(); });
  anchor.after(btn);
}
