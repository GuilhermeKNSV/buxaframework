import { MODULE_ID } from "../../data/module.mjs";
import { readZone, zoneRef, linkPlanAcross, ZONE_VERSION } from "../../core/scene/zones.mjs";
import { kindOfRegion, areaFlag } from "../../core/scene/areas.mjs";
import { pickerView } from "../../core/scene/link-picker.mjs";

/**
 * Teleport links from the Zones panel (board 115 B, owner 2026-12-05). The GM picks where a zone leads from map
 * previews (no map loads); linking sets both ends (core/scene/zones linkPlanAcross), a zone that led somewhere else
 * frees its old partner, and unlinking keeps the zone a teleport zone (not linked yet).
 * deps: { env, gateway, L, F, notify }
 */
export function createTeleportLinks({ env, gateway, L, F, notify }) {
  const doc = env.document;
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const zoneOf = (r) => readZone(r?._source?.flags?.[MODULE_ID]?.zone);
  const sceneName = (s) => s?.navName || s?.name || "";
  const regionName = (r) => r?.name || L("BUXA.Zone.Unnamed");
  const imgOf = (s) => s?.initialLevel?.background?.src || s?.firstLevel?.background?.src || s?.thumb || "";
  const regionAt = (uuid) => { try { return env.foundry.utils.fromUuidSync(uuid) ?? null; } catch { return null; } };

  /** Where a zone leads now: { uuid, name, map, img, here } or null (gone links read as null). */
  function target(region) {
    const z = zoneOf(region);
    if (!z) return null;
    const uuid = zoneRef(z.to, region.parent?.id);
    const r = regionAt(uuid);
    if (!r) return { uuid, name: L("BUXA.Zone.Gone"), map: "", img: "", here: false, gone: true };
    return { uuid, name: regionName(r), map: sceneName(r.parent), img: imgOf(r.parent), here: r.parent?.id === region.parent?.id, gone: false };
  }

  function scenesData() {
    return [...(env.game.scenes ?? [])].map((s) => {
      const d = s.dimensions ?? {};
      return {
        id: s.id, name: sceneName(s), img: imgOf(s),
        rect: { x: d.sceneX ?? 0, y: d.sceneY ?? 0, width: d.sceneWidth ?? s.width ?? 0, height: d.sceneHeight ?? s.height ?? 0 },
        regions: [...(s.regions ?? [])].map((r) => ({ uuid: r.uuid, name: regionName(r), shapes: r._source?.shapes ?? [], kind: kindOfRegion(r._source?.flags?.[MODULE_ID]), zone: zoneOf(r) }))
      };
    });
  }

  function allRegions() {
    const all = new Map();
    for (const s of env.game.scenes ?? []) for (const r of s.regions ?? []) all.set(r.uuid, { sceneId: s.id, zone: zoneOf(r), doc: r });
    return all;
  }

  /** Writes a link plan; a region left without a link stays a teleport zone (not linked) instead of a plain one. */
  async function write(plan, all) {
    for (const [uuid, flag] of Object.entries(plan)) {
      const d = all.get(uuid)?.doc;
      if (!d) continue;
      await gateway.updateFlag(d, "zone", () => flag, { context: { action: "zone-link" } });
      if (!flag) await gateway.update(d, { [`flags.${MODULE_ID}.area`]: areaFlag("teleport") }, { context: { action: "zone-link" } });
    }
  }

  async function link(region, toUuid) {
    const all = allRegions();
    const cur = zoneOf(region);
    const next = { schemaVersion: ZONE_VERSION, type: cur?.type ?? "ask", text: cur?.text ?? "", button: cur?.button ?? "", fade: cur?.fade === true, to: toUuid };
    await write(linkPlanAcross(all, region.uuid, next), all);
    const t = regionAt(toUuid);
    notify("info", F("BUXA.Zone.Linked", { a: regionName(region), b: t ? `${sceneName(t.parent)} · ${regionName(t)}` : "?" }));
  }

  async function unlink(region) {
    if (!zoneOf(region)) return;
    const all = allRegions();
    await write(linkPlanAcross(all, region.uuid, undefined), all);
  }

  /**
   * A linked zone deleted with Foundry's own Regions tools: its partner forgets it (bug hunt 2026-12-06). The deleted
   * document still carries its flags; only the active GM writes.
   */
  async function forgetDeleted(region) {
    if (env.game.users?.activeGM?.isSelf !== true || !zoneOf(region)) return;
    const all = allRegions();
    all.set(region.uuid, { sceneId: region.parent?.id, zone: zoneOf(region), doc: null });
    const plan = linkPlanAcross(all, region.uuid, undefined);
    delete plan[region.uuid];
    await write(plan, all);
  }

  /** Ask / button, the text shown, black screen: this zone only (its partner keeps its own). */
  async function setting(region, patch) {
    const cur = region._source?.flags?.[MODULE_ID]?.zone;
    if (!zoneOf(region)) return;
    await gateway.updateFlag(region, "zone", () => ({ ...cur, ...patch, schemaVersion: ZONE_VERSION }), { context: { action: "zone-setting" } });
  }

  /** Opens the other map on the zone a teleport leads to. */
  async function goThere(region) {
    const t = target(region);
    const r = t && !t.gone ? regionAt(t.uuid) : null;
    if (!r) return notify("warn", L("BUXA.Zone.Gone"));
    if (r.parent?.id !== env.canvas?.scene?.id) await r.parent.view();
    const b = r.bounds ?? r.object?.bounds;
    if (b) env.canvas?.animatePan?.({ x: b.x + b.width / 2, y: b.y + b.height / 2 });
    return undefined;
  }

  /* ---- The picker (board 115 B) ---- */
  let box = null;
  function closePicker() { box?.remove(); box = null; doc.removeEventListener("keydown", onKey, true); }
  function onKey(e) { if (e.key === "Escape") { e.stopPropagation(); closePicker(); } }

  function pickerHtml(region, state) {
    const v = pickerView(scenesData(), { here: region.parent?.id, self: region.uuid, current: target(region)?.uuid ?? "", query: state.query, pick: state.pick });
    const maps = v.maps.map((m) => `<button type="button" class="bxf-tpl__map${m.on ? " is-on" : ""}" data-tpl-map="${esc(m.id)}" aria-pressed="${m.on}">`
      + `<span class="bxf-tpl__thumb"${m.img ? ` style="background-image:url('${esc(m.img)}')"` : ""}></span>`
      + `<span><b>${esc(m.name)}</b><small>${esc([m.here ? L("BUXA.TpLink.ThisMap") : "", m.count ? F("BUXA.TpLink.Zones", { n: m.count }) : L("BUXA.TpLink.NoZones")].filter(Boolean).join(" · "))}</small></span></button>`).join("");
    const nameOf = (uuid) => { const r = regionAt(uuid); return r ? regionName(r) : ""; };
    const zone = (z) => {
      if (!z.box) return "";
      const used = z.linkedTo && z.linkedTo !== region.uuid && !z.current;
      const cls = ["bxf-tpl__zone", z.self ? "is-self" : "", used ? "is-used" : "", z.current ? "is-current" : "", z.match ? "is-match" : ""].filter(Boolean).join(" ");
      return `<button type="button" class="${cls}" style="left:${z.box.left}%;top:${z.box.top}%;width:${z.box.width}%;height:${z.box.height}%" data-tpl-zone="${esc(z.uuid)}"${z.self ? " disabled" : ""}${used ? ` data-tpl-used="${esc(z.name)}"` : ""}><span>${esc(z.name)}</span></button>`;
    };
    // Full names under the picture (a small box cuts its name short), with where a taken zone leads now.
    const chips = v.zones.filter((z) => !z.self).map((z) => {
      const used = z.linkedTo && z.linkedTo !== region.uuid && !z.current;
      return `<button type="button" class="bxf-tpl__chip${z.current ? " is-current" : ""}${used ? " is-used" : ""}" data-tpl-zone="${esc(z.uuid)}"${used ? ` data-tpl-used="${esc(z.name)}"` : ""}>${esc(z.name)}${used ? `<small>→ ${esc(nameOf(z.linkedTo))}</small>` : ""}</button>`;
    }).join("");
    const preview = !v.map ? `<p class="bxf-tpl__empty">${esc(L("BUXA.TpLink.NoMaps"))}</p>`
      : `<div class="bxf-tpl__pic" style="aspect-ratio:${v.map.aspect}${v.map.img ? `;background-image:url('${esc(v.map.img)}')` : ""}">${v.zones.map(zone).join("")}</div>`
        + (chips ? `<div class="bxf-tpl__chips">${chips}</div>` : `<p class="bxf-tpl__empty">${esc(L("BUXA.TpLink.DrawOne"))}</p>`);
    return `<div class="bxf-tpl__hd"><b>${esc(F("BUXA.TpLink.Title", { name: regionName(region) }))}</b>`
      + `<input type="search" class="bxf-tpl__search" data-tpl-search value="${esc(state.query)}" placeholder="${esc(L("BUXA.TpLink.Search"))}" aria-label="${esc(L("BUXA.TpLink.Search"))}">`
      + `<button type="button" class="bxf-zonesui__x" data-tpl-close aria-label="${esc(L("BUXA.Common.Close"))}">✕</button></div>`
      + `<div class="bxf-tpl__bd"><div class="bxf-tpl__maps">${maps}</div><div class="bxf-tpl__view">${preview}</div></div>`
      + `<div class="bxf-tpl__ft">${esc(L("BUXA.TpLink.Foot"))}</div>`;
  }

  function openPicker(region, onDone = () => {}) {
    closePicker();
    const state = { query: "", pick: null };
    box = doc.createElement("div");
    box.className = "bxf bxf-tpl";
    box.setAttribute("role", "dialog");
    const draw = (focusSearch = false) => {
      if (!box) return;
      const caret = box.querySelector("[data-tpl-search]")?.selectionStart ?? null;
      box.innerHTML = pickerHtml(region, state);
      if (focusSearch) { const s = box.querySelector("[data-tpl-search]"); s?.focus({ preventScroll: true }); if (caret !== null) s?.setSelectionRange?.(caret, caret); }
    };
    box.addEventListener("input", (e) => { if (e.target.matches?.("[data-tpl-search]")) { state.query = e.target.value; state.pick = null; draw(true); } });
    box.addEventListener("click", async (e) => {
      if (e.target.closest("[data-tpl-close]")) return closePicker();
      const m = e.target.closest("[data-tpl-map]");
      if (m) { state.pick = m.dataset.tplMap; return draw(); }
      const z = e.target.closest("[data-tpl-zone]");
      if (!z || z.disabled) return undefined;
      if (z.dataset.tplUsed) {
        const ok = await env.foundry.applications.api.DialogV2.confirm({ window: { title: L("BUXA.TpLink.RelinkTitle") }, content: `<p>${esc(F("BUXA.TpLink.RelinkAsk", { name: z.dataset.tplUsed }))}</p>` });
        if (!ok) return undefined;
      }
      closePicker();
      await link(region, z.dataset.tplZone);
      return onDone();
    });
    doc.body.append(box);
    doc.addEventListener("keydown", onKey, true);
    draw(true);
  }

  return { target, link, unlink, forgetDeleted, setting, goThere, openPicker, closePicker, isOpen: () => box !== null };
}
