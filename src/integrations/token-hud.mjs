/**
 * Lean token right-click menu (owner 2026-11-13): Foundry's token HUD without elevation, lock, status effects and
 * movement action (each button and its palette). Visibility, combat, target, sort and the token's settings stay.
 * Setting off (world "tokenHudLean"): Foundry's full HUD.
 * Verified: templates/hud/token-hud.hbs (`.attribute.elevation`, `[data-action=locked]`,
 * `[data-action=togglePalette][data-palette=effects|movementActions]` and `.palette[data-palette=…]`); the
 * ApplicationV2 render hook `renderTokenHUD(app, element)`.
 *
 * deps: { env, enabled() → boolean, looks? (services/looks: the Looks strip, board 43) }
 */
export const LEAN_HIDDEN = Object.freeze([
  ".attribute.elevation",
  '[data-action="locked"]',
  '[data-palette="effects"]',
  '[data-palette="movementActions"]'
]);

/** Removes the controls the lean menu leaves out. → how many were removed */
export function leanTokenHud(element) {
  let n = 0;
  for (const sel of LEAN_HIDDEN) for (const el of element?.querySelectorAll?.(sel) ?? []) { el.remove(); n += 1; }
  return n;
}

/**
 * Looks (board 43): a button in the right column opens a strip of the actor's looks; a click wears one on this token.
 * Owners and the GM; only when the actor has looks. Our own click handling (not Foundry's togglePalette action).
 * looks: { read(actor), wearOnToken(tokenDoc, id) }, L(key), warn(reason), doc (the DOM document)
 */
export function addLooksStrip(root, token, { looks, L, warn = () => {}, doc }) {
  const tokenDoc = token?.document;
  const actor = tokenDoc?.actor;
  if (!actor || !tokenDoc.isOwner) return false;
  const l = looks.read(actor);
  const col = root.querySelector(".col.right");
  if (!l.cards.length || !col) return false;
  const wrap = doc.createElement("div");
  wrap.className = "bxf-lk-hudwrap";
  const btn = doc.createElement("button");
  btn.type = "button";
  btn.className = "control-icon";
  btn.dataset.bxfLooks = "";
  btn.setAttribute("aria-label", L("BUXA.Lk.Switch"));
  btn.dataset.tooltip = L("BUXA.Lk.Switch");
  btn.innerHTML = '<i class="fa-solid fa-masks-theater" inert></i>';
  const strip = doc.createElement("div");
  strip.className = "bxf bxf-lk-hud";
  for (const c of l.cards) {
    const b = doc.createElement("button");
    b.type = "button";
    b.dataset.lookId = c.id;
    if (c.id === l.worn) b.classList.add("is-on");
    const i = doc.createElement("i");
    if (c.token || c.art) { const img = doc.createElement("img"); img.src = c.token || c.art; img.alt = ""; i.append(img); }
    const name = doc.createElement("span");
    name.textContent = c.name;
    const small = doc.createElement("small");
    small.textContent = c.id === l.worn ? L("BUXA.Lk.WornShort") : L(`BUXA.Lk.Anims.${c.anim}.Name`);
    b.append(i, name, small);
    strip.append(b);
  }
  btn.addEventListener("click", (ev) => {
    ev.preventDefault();
    const on = !strip.classList.contains("is-open");
    strip.classList.toggle("is-open", on);
    btn.classList.toggle("active", on);
  });
  strip.addEventListener("click", (ev) => {
    const id = ev.target.closest?.("[data-look-id]")?.dataset.lookId;
    if (!id) return;
    ev.preventDefault();
    strip.classList.remove("is-open");
    looks.wearOnToken(tokenDoc, id).then((r) => { if (!r.ok && r.reason !== "not-allowed") warn(r.reason); });
  });
  wrap.append(btn, strip);
  col.append(wrap);
  return true;
}

export function installTokenHud({ env, enabled, looks = null }) {
  env.Hooks.on("renderTokenHUD", (app, element) => {
    const root = element instanceof env.HTMLElement ? element : element?.[0];
    if (!root) return;
    if (enabled()) leanTokenHud(root);
    if (looks) {
      const L = (k) => env.game.i18n.localize(k);
      const warn = (reason) => env.ui?.notifications?.warn(L(env.game.i18n.has(`BUXA.Lk.Fail.${reason}`) ? `BUXA.Lk.Fail.${reason}` : "BUXA.Lk.Fail.failed"));
      addLooksStrip(root, app.object, { looks, L, warn, doc: env.document });
    }
  });
}
