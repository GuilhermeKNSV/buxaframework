import { MODULE_ID } from "../../data/module.mjs";
import { readArea, readNamed, NAMED_STYLES } from "../../core/scene/areas.mjs";
import { esc } from "../../core/html.mjs";
import { isPicture } from "../../core/summons/summon.mjs";
import { btn, flip, seg, step } from "../base/kit.mjs";

/**
 * Named zones (board 99): walking into one shows the place's name on the mover's screen, like entering a new area
 * in an RPG (Center, Corner or Cinematic), then it fades by itself. Only the client of the user who moved the token
 * reacts; "first time only" is remembered per player (user flag `namedSeen`, region uuids).
 * Verified V14: Hooks "moveToken"(document, movement, operation, user), Token#movementAnimationPromise,
 * TokenDocument#regions, foundry.audio.AudioHelper.play.
 */
const namedOf = (r) => readArea(r?._source?.flags?.[MODULE_ID]?.area)?.named ?? null;

/** A Named zone's own settings (GM drawer, Zones). `data-text` / `data-set` / `data-num` / `data-flip` named.<field> */
export function namedFields(r, L) {
  const n = namedOf(r) ?? readNamed({});
  const text = (field, value, hint) => `<label class="bxf-gmd__field"><span>${esc(L(`BUXA.Area.Named.${hint}`))}</span><input class="bxf-k-in" type="text" data-text="named.${field}" value="${esc(value)}"${field === "title" ? ` placeholder="${esc(r.name)}"` : ""}></label>`;
  return `${text("title", n.title, "Title")}${text("subtitle", n.subtitle, "Subtitle")}
<div class="bxf-gmd__stack"><span>${esc(L("BUXA.Area.Named.StyleLabel"))}</span>${seg("named.style", NAMED_STYLES.map((s) => [s, L(`BUXA.Area.Named.Style.${s}`)]), n.style, { label: L("BUXA.Area.Named.StyleLabel") })}</div>
<div class="bxf-gmd__line"><span>${esc(L("BUXA.Area.Named.Color"))}</span><input type="color" class="bxf-gmd__color" data-text="named.color" value="${n.color}" aria-label="${esc(L("BUXA.Area.Named.Color"))}"></div>
<div class="bxf-gmd__line"><span>${esc(L("BUXA.Area.Named.Stays"))}</span>${step("named.seconds", n.seconds, { min: 1.5, max: 12, by: 0.5, label: L("BUXA.Area.Named.Stays"), unit: "s" })}</div>
<div class="bxf-gmd__field"><span>${esc(L("BUXA.Area.Named.Sound"))}</span><div class="bxf-gmd__btns"><input class="bxf-k-in" type="text" data-text="named.sound" value="${esc(n.sound)}" aria-label="${esc(L("BUXA.Area.Named.Sound"))}">${btn("named-sound", L("BUXA.Gmd.Zones.PickSound"))}</div></div>${flip("named.once", n.once, L("BUXA.Area.Named.Once"))}`;
}

/** One edit of those fields. → the changes to write on the region */
export const namedChange = (r, field, value) => ({ [`flags.${MODULE_ID}.area.named`]: readNamed({ ...(namedOf(r) ?? readNamed({})), [field]: value }) });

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
    if (!user?.isSelf || isPicture(tokenDoc)) return;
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
