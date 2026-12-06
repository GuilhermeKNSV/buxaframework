import { MODULE_ID } from "../../data/module.mjs";
import { readArea, readNamed, NAMED_STYLES } from "../../core/scene/areas.mjs";

/**
 * Named zones (board 99): walking into one shows the place's name on the mover's screen, like entering a new area
 * in an RPG (Center, Corner or Cinematic), then it fades by itself. Only the client of the user who moved the token
 * reacts; "first time only" is remembered per player (user flag `namedSeen`, region uuids).
 * Verified V14: Hooks "moveToken"(document, movement, operation, user), Token#movementAnimationPromise,
 * TokenDocument#regions, foundry.audio.AudioHelper.play.
 */
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const namedOf = (r) => readArea(r?._source?.flags?.[MODULE_ID]?.area)?.named ?? null;

/** The Zones tool box's extra fields for a Named zone. */
export function namedFields(r, L) {
  const n = namedOf(r) ?? readNamed({});
  const styles = NAMED_STYLES.map((s) => `<option value="${s}"${s === n.style ? " selected" : ""}>${esc(L(`BUXA.Area.Named.Style.${s}`))}</option>`).join("");
  return `<input type="text" data-area-named="title" value="${esc(n.title)}" placeholder="${esc(r.name)}" aria-label="${esc(L("BUXA.Area.Named.Title"))}">
<input type="text" data-area-named="subtitle" value="${esc(n.subtitle)}" placeholder="${esc(L("BUXA.Area.Named.Subtitle"))}" aria-label="${esc(L("BUXA.Area.Named.Subtitle"))}">
<select data-area-named="style" aria-label="${esc(L("BUXA.Area.Named.StyleLabel"))}">${styles}</select>
<span class="bxf-zonesui__line"><input type="color" data-area-named="color" value="${n.color}" aria-label="${esc(L("BUXA.Area.Named.Color"))}"><input type="number" min="1.5" max="12" step="0.5" data-area-named="seconds" value="${n.seconds}" aria-label="${esc(L("BUXA.Area.Named.Seconds"))}"><span>${esc(L("BUXA.Area.Named.Seconds"))}</span></span>
<input type="text" data-area-named="sound" value="${esc(n.sound)}" placeholder="${esc(L("BUXA.Area.Named.Sound"))}" aria-label="${esc(L("BUXA.Area.Named.Sound"))}">
<label class="bxf-zonesui__line"><input type="checkbox" data-area-named="once" ${n.once ? "checked" : ""}> ${esc(L("BUXA.Area.Named.Once"))}</label>`;
}

/** One edit of those fields. → the changes to write on the region */
export function namedChange(r, field, input) {
  const n = { ...(namedOf(r) ?? readNamed({})) };
  n[field] = field === "once" ? input.checked : field === "seconds" ? Number(input.value) : input.value;
  return { [`flags.${MODULE_ID}.area.named`]: readNamed(n) };
}

export function createNamedZones({ env }) {
  const doc = env.document;
  const inside = new Map(); // tokenId → Set of named region ids
  const idsOf = (tokenDoc) => new Set([...(tokenDoc.regions ?? [])].filter((r) => namedOf(r)).map((r) => r.id));

  function seen(region) {
    const list = env.game.user.getFlag?.(MODULE_ID, "namedSeen") ?? [];
    return Array.isArray(list) && list.includes(region.uuid);
  }
  function remember(region) {
    const list = env.game.user.getFlag?.(MODULE_ID, "namedSeen") ?? [];
    env.game.user.setFlag?.(MODULE_ID, "namedSeen", [...(Array.isArray(list) ? list : []), region.uuid].slice(-500)).catch(() => {});
  }

  /** The announcement itself. */
  function show(region) {
    const n = namedOf(region);
    if (!n) return;
    if (n.once && seen(region)) return;
    if (n.once) remember(region);
    doc.querySelector(".bxf-namedz")?.remove();
    const el = doc.createElement("div");
    el.className = `bxf bxf-namedz is-${n.style}`;
    el.style.setProperty("--nz", n.color);
    el.style.setProperty("--nz-ms", `${Math.round(n.seconds * 1000)}ms`);
    el.setAttribute("aria-live", "polite");
    el.innerHTML = `${n.style === "cinematic" ? '<span class="bxf-namedz__bar"></span><span class="bxf-namedz__bar is-low"></span>' : ""}<div class="bxf-namedz__text">${n.style === "center" ? '<span class="bxf-namedz__line"></span>' : ""}<b>${esc(n.title || region.name)}</b>${n.style === "center" ? '<span class="bxf-namedz__line"></span>' : ""}${n.subtitle ? `<span class="bxf-namedz__sub">${esc(n.subtitle)}</span>` : ""}</div>`;
    doc.body.append(el);
    if (n.sound) env.foundry.audio?.AudioHelper?.play?.({ src: n.sound, volume: 0.8, loop: false }, false);
    el.addEventListener("animationend", (e) => { if (e.target === el) el.remove(); });
    env.setTimeout(() => el.remove(), n.seconds * 1000 + 1500);
  }

  async function onMove(tokenDoc, movement, _operation, user) {
    if (!user?.isSelf) return;
    try { await tokenDoc.object?.movementAnimationPromise; } catch { /* moved away meanwhile */ }
    // A move replaced mid-animation: only the newest one announces (bug hunt 2026-12-06).
    if (tokenDoc.movement?.id && movement?.id && tokenDoc.movement.id !== movement.id) return;
    const before = inside.get(tokenDoc.id) ?? new Set();
    const now = idsOf(tokenDoc);
    inside.set(tokenDoc.id, now);
    const entered = [...now].find((id) => !before.has(id));
    if (entered) show(tokenDoc.parent.regions.get(entered));
  }

  function seed() {
    inside.clear();
    for (const t of env.canvas?.scene?.tokens ?? []) inside.set(t.id, idsOf(t));
  }

  function mount() {
    env.Hooks.on("moveToken", onMove);
    env.Hooks.on("canvasReady", seed);
    if (env.canvas?.ready) seed();
  }

  return { mount, show };
}
