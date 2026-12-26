import { MODULE_ID } from "../../data/module.mjs";
import { findUses } from "../../core/links/used-in.mjs";
import { linkOf } from "./links.mjs";
import { esc } from "../../core/html.mjs";

const SKILL_KINDS = new Set(["magic", "passive", "branch", "form"]);

/**
 * "Used in" (board 101, owner 2026-11-29): a small "Used in N" button in the header of the item / skill
 * configuration, the Summon settings and a journal's page (GM only). Click → the list; each row opens that document.
 * Hidden when nothing uses it. The world is scanned when a window draws, and the scan is kept until a document changes.
 * deps: { env }
 */
export function setupUsedIn({ env }) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  let cache = null;
  for (const doc of ["Item", "JournalEntry", "Actor", "Scene"]) for (const h of ["create", "update", "delete"]) env.Hooks.on(`${h}${doc}`, () => { cache = null; });

  function sources() {
    if (cache) return cache;
    const own = (d) => d._source?.flags?.[MODULE_ID];
    const out = [];
    for (const i of env.game.items?.contents ?? []) if (own(i)) out.push({ kind: SKILL_KINDS.has(own(i).item?.kind) ? "skill" : "item", uuid: i.uuid, name: i.name, data: own(i) });
    for (const j of env.game.journal?.contents ?? []) if (own(j)) out.push({ kind: own(j).tree ? "tree" : own(j).journal?.type === "quest" ? "quest" : "journal", uuid: j.uuid, name: j.name, data: own(j), treeId: j.id });
    for (const a of env.game.actors?.contents ?? []) if (own(a)?.summon) out.push({ kind: "summon", uuid: a.uuid, name: a.name, data: { summon: own(a).summon } });
    for (const s of env.game.scenes?.contents ?? []) if (own(s)?.loot) out.push({ kind: "shop", uuid: s.uuid, name: s.name, data: { loot: own(s).loot } });
    cache = out;
    return out;
  }

  function targetOf(app) {
    const cls = app?.options?.classes ?? [];
    if (cls.includes("bxf-item-config")) return { uuid: app.item?.uuid, anchor: ".bxf-config__item", after: true };
    if (cls.includes("bxf-summoncfg")) return { uuid: app.actor?.uuid, anchor: ".bxf-config__item", after: true, own: "summons" };
    if (cls.includes("bxf-jp") && app.current) return { uuid: env.game.journal?.get(app.current)?.uuid, anchor: ".bxf-cx__foot, .bxf-cx__body" };
    return null;
  }

  async function openUse(u) {
    const src = sources().find((s) => s.uuid === u.uuid);
    if (src?.kind === "tree") return linkOf("trees")?.edit(src.treeId);
    const doc = await env.foundry.utils.fromUuid(u.uuid);
    return doc?.sheet?.render(true);
  }

  env.Hooks.on("renderApplicationV2", (app, element) => {
    if (!env.game.user?.isGM) return;
    const t = targetOf(app);
    const root = element instanceof HTMLElement ? element : app.element;
    const anchor = t?.uuid ? root?.querySelector(t.anchor) : null;
    const holder = t?.after ? anchor?.parentElement : anchor;
    if (!anchor || holder?.querySelector(":scope > .bxf-usedin")) return;
    // A summon's window has its own page for what calls it.
    const uses = findUses(t.uuid, sources()).filter((u) => u.role !== t.own);
    if (!uses.length) return;
    const box = env.document.createElement("div");
    box.className = "bxf-usedin";
    box.innerHTML = `<button type="button" class="bxf-usedin__pill" aria-expanded="false">${esc(F("BUXA.UsedIn.Count", { n: uses.length }))}</button>
<div class="bxf-usedin__list" hidden>${uses.map((u, i) => `<button type="button" class="bxf-usedin__row" data-i="${i}"><span class="bxf-usedin__kind">${esc(L(`BUXA.UsedIn.Kind.${u.kind}`))}</span><b>${esc(u.name)}</b>${u.where ? `<span class="bxf-usedin__where">${esc(u.where)}</span>` : ""}<span class="bxf-usedin__role">${esc(L(`BUXA.UsedIn.Role.${u.role}`))}</span></button>`).join("")}</div>`;
    const pill = box.querySelector(".bxf-usedin__pill");
    const list = box.querySelector(".bxf-usedin__list");
    pill.addEventListener("click", (e) => { e.stopPropagation(); list.hidden = !list.hidden; pill.setAttribute("aria-expanded", String(!list.hidden)); });
    list.addEventListener("click", (e) => { const r = e.target.closest("[data-i]"); if (r) openUse(uses[Number(r.dataset.i)]); });
    if (t.after) anchor.after(box); else anchor.append(box);
  });
}
