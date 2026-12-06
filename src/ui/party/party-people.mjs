import { MODULE_ID } from "../../data/module.mjs";
import * as P from "../../core/party/party.mjs";
import { rarityColorVar } from "../../core/rarity.mjs";
import { buxaRulesOf, pickedBuxaItem } from "../base/buxa-items.mjs";
import { openMenu } from "../trees/editor-menu.mjs";
import { notices } from "../base/notices.mjs";
import { peopleView } from "./people-context.mjs";
import { setupPartyAsk } from "./party-ask.mjs";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/**
 * The Party Sheet's People tab (board 64): "Players" (every player character) and the GM's own groups for NPCs, mobs,
 * bosses… (name, colour, portrait size, hidden from players), subtabs (normal: portraits; advanced: one actor per row
 * with the items, skills and effects it offers), and an actor picker beside the tab (GM) to drag actors in.
 * Players right-click what an NPC offers → Ask to use (party-ask.mjs).
 * deps: { env, party, authority, itemUse }
 */
export function createPartyPeople({ env, party, authority, itemUse }) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const fromUuid = (u) => { try { return env.foundry.utils.fromUuidSync?.(u) ?? null; } catch { return null; } };
  const newId = () => env.foundry.utils.randomID(12);
  const asker = authority && itemUse ? setupPartyAsk({ env, party, authority, itemUse }) : null;
  const isGM = () => env.game.user?.isGM === true;

  const actorOf = (uuid) => {
    const a = fromUuid(uuid);
    return a?.documentName === "Actor" ? { uuid: a.uuid, name: a.name, img: a.img, canOpen: isGM() || (a.testUserPermission?.(env.game.user, "OBSERVER") === true && a.sheet?.isVisible !== false) } : null;
  };
  const itemOf = (uuid) => {
    const i = fromUuid(uuid);
    if (!i) return null;
    return { uuid: i.uuid, name: i.name, img: i.img, color: rarityColorVar(buxaRulesOf(i)?.rarity ?? "common") };
  };
  const players = () => [...(env.game.actors ?? [])].filter((a) => a.type === "character" && a.hasPlayerOwner).map((a) => actorOf(a.uuid)).filter(Boolean);

  function context(sheet) {
    const st = (sheet.people ??= { sub: null, picker: false, query: "" });
    const q = st.query.trim().toLowerCase();
    const pool = st.picker && isGM() ? [...env.game.actors].filter((a) => !party.isParty(a) && (!q || a.name.toLowerCase().includes(q))).sort((a, b) => a.name.localeCompare(b.name)).slice(0, 200)
      .map((a) => ({ uuid: a.uuid, name: a.name, img: a.img, sub: a.type === "character" ? L("BUXA.PartyPeople.Character") : L("BUXA.PartyPeople.Npc") })) : [];
    return peopleView({ p: party.read(), sub: st.sub, isGM: isGM(), players: players(), actorOf, itemOf, picker: { open: st.picker, query: st.query, actors: pool }, L, F });
  }

  // --- GM dialogs -----------------------------------------------------------------------------------------------
  const form = (title, html, read) => env.foundry.applications.api.DialogV2.prompt({
    window: { title }, classes: ["bxf", "bxf-dialog"], content: html,
    ok: { label: L("BUXA.PartyPeople.Save"), callback: (_e, b) => read(b.form.elements) }
  }).catch(() => null);

  const groupForm = (g) => form(g ? L("BUXA.PartyPeople.EditGroup") : L("BUXA.PartyPeople.NewGroup"),
    `<label class="bxf-field"><span>${L("BUXA.PartyPeople.Name")}</span><input type="text" name="name" value="${esc(g?.name ?? "")}" maxlength="${P.PARTY_LIMITS.name}" autofocus></label>
     <label class="bxf-field"><span>${L("BUXA.PartyPeople.Color")}</span><input type="color" name="color" value="${esc(g?.color ?? "#7cc8ff")}"></label>
     <label class="bxf-field"><span>${L("BUXA.PartyPeople.Size")}</span><select name="size">${P.GROUP_SIZES.map((s) => `<option value="${s}"${(g?.size ?? "md") === s ? " selected" : ""}>${L(`BUXA.PartyPeople.Sizes.${s}`)}</option>`).join("")}</select></label>
     <label class="bxf-check"><input type="checkbox" name="hidden"${g?.hidden ? " checked" : ""}> ${L("BUXA.PartyPeople.HideGroup")}</label>`,
    (f) => ({ name: f.name.value.trim(), color: f.color.value, size: f.size.value, hidden: f.hidden.checked }));

  const subForm = (s) => form(s ? L("BUXA.PartyPeople.EditSub") : L("BUXA.PartyPeople.NewSub"),
    `<label class="bxf-field"><span>${L("BUXA.PartyPeople.Name")}</span><input type="text" name="name" value="${esc(s?.name ?? "")}" maxlength="${P.PARTY_LIMITS.name}" autofocus></label>
     ${s ? "" : `<label class="bxf-field"><span>${L("BUXA.PartyPeople.SubKind")}</span><select name="kind">${P.SUBTAB_KINDS.map((k) => `<option value="${k}">${L(`BUXA.PartyPeople.Kind.${k}`)} · ${L(`BUXA.PartyPeople.KindSay.${k}`)}</option>`).join("")}</select></label>`}
     <label class="bxf-check"><input type="checkbox" name="hidden"${s?.hidden ? " checked" : ""}> ${L("BUXA.PartyPeople.HideSub")}</label>`,
    (f) => ({ name: f.name.value.trim(), kind: f.kind?.value, hidden: f.hidden.checked }));

  const sure = (text) => env.foundry.applications.api.DialogV2.confirm({ window: { title: L("BUXA.PartyPeople.Remove") }, classes: ["bxf", "bxf-dialog"], content: `<p>${text}</p>`, rejectClose: false }).catch(() => false);
  const edit = (fn) => party.edit(fn, "party-people");

  async function act(sheet, b) {
    const st = sheet.people;
    const sub = st.sub;
    const gid = b.dataset.group;
    const p = party.read();
    const groups = sub ? p.subtabs.find((s) => s.id === sub)?.groups ?? [] : p.groups;
    switch (b.dataset.pp) {
      case "picker": st.picker = !st.picker; return sheet.render();
      case "addGroup": { const v = await groupForm(null); if (v?.name) await edit((x) => P.addGroup(x, { id: newId(), ...v }, sub)); return null; }
      case "editGroup": { const g = groups.find((x) => x.id === gid); const v = g ? await groupForm(g) : null; if (v?.name) await edit((x) => P.patchGroup(x, gid, v, sub)); return null; }
      case "delGroup": { const g = groups.find((x) => x.id === gid); if (g && await sure(F("BUXA.PartyPeople.RemoveGroupAsk", { name: esc(g.name) }))) await edit((x) => P.removeGroup(x, gid, sub)); return null; }
      case "upGroup": return edit((x) => P.moveGroup(x, gid, -1, sub));
      case "downGroup": return edit((x) => P.moveGroup(x, gid, 1, sub));
      case "addSub": { const v = await subForm(null); if (v?.name) { const id = newId(); await edit((x) => P.addSubtab(x, { id, ...v })); st.sub = id; sheet.render(); } return null; }
      case "editSub": { const s = p.subtabs.find((x) => x.id === sub); const v = s ? await subForm(s) : null; if (v?.name) await edit((x) => P.patchSubtab(x, sub, { name: v.name, hidden: v.hidden })); return null; }
      case "delSub": { const s = p.subtabs.find((x) => x.id === sub); if (s && await sure(F("BUXA.PartyPeople.RemoveSubAsk", { name: esc(s.name) }))) { await edit((x) => P.removeSubtab(x, sub)); st.sub = null; sheet.render(); } return null; }
      default: return null;
    }
  }

  /** Right-click a portrait, a row or an offered item. */
  function menuFor(sheet, e) {
    const st = sheet.people;
    const face = e.target.closest("[data-pp-face]");
    const slot = e.target.closest("[data-pp-slot]");
    const row = e.target.closest("[data-pp-row]");
    const items = [];
    if (slot) {
      const npc = row?.dataset.ppRow;
      const name = fromUuid(npc)?.name ?? "";
      if (!isGM() && asker) items.push({ label: F("BUXA.PartyPeople.AskUse", { npc: name }), icon: "fa-solid fa-hand", run: () => asker.ask(npc, slot.dataset.ppSlot) });
      items.push({ label: L("BUXA.PartyPeople.Details"), icon: "fa-solid fa-circle-info", run: () => fromUuid(slot.dataset.ppSlot)?.sheet?.render(true) });
      if (isGM()) items.push({ sep: true }, { label: L("BUXA.PartyPeople.RemoveSlot"), icon: "fa-solid fa-xmark", danger: true, run: () => edit((x) => P.removeSlot(x, st.sub, npc, slot.dataset.ppSlot)) });
    } else if (face || row) {
      const uuid = face?.dataset.ppFace ?? row.dataset.ppRow;
      const a = actorOf(uuid);
      if (a?.canOpen) items.push({ label: L("BUXA.PartyPeople.Open"), icon: "fa-solid fa-user", run: () => fromUuid(uuid)?.sheet?.render(true) });
      const gid = face?.closest("[data-pp-group]")?.dataset.ppGroup;
      if (isGM() && face && gid && gid !== "players") items.push({ sep: true }, { label: L("BUXA.PartyPeople.RemoveFromGroup"), icon: "fa-solid fa-xmark", danger: true, run: () => edit((x) => P.removeActor(x, gid, uuid, st.sub)) });
      if (isGM() && row && !face) items.push({ sep: true }, { label: L("BUXA.PartyPeople.RemoveRow"), icon: "fa-solid fa-xmark", danger: true, run: () => edit((x) => P.removeRow(x, st.sub, uuid)) });
    }
    if (!items.length) return;
    e.preventDefault();
    openMenu(sheet.element, e.clientX, e.clientY, items);
  }

  /** Drops: an actor onto a group (or the advanced rows); a Buxa item onto an NPC's row (copied onto that NPC). */
  async function drop(sheet, e) {
    const zone = e.target.closest("[data-pp-group], [data-pp-rows], [data-pp-row]");
    if (!zone || !isGM()) return;
    e.preventDefault();
    let data = null;
    try { data = JSON.parse(e.dataTransfer.getData("text/plain")); } catch { return; }
    const st = sheet.people;
    if (data?.type === "Actor" && data.uuid) {
      if (zone.dataset.ppGroup && zone.dataset.ppGroup !== "players") await edit((x) => P.addActor(x, zone.dataset.ppGroup, data.uuid, st.sub));
      else if (zone.matches("[data-pp-rows], [data-pp-row]")) await edit((x) => P.addRow(x, st.sub, data.uuid));
      return;
    }
    const row = zone.closest("[data-pp-row]");
    if (data?.type !== "Item" || !row) return;
    const item = await pickedBuxaItem(env, data);
    const npc = fromUuid(row.dataset.ppRow);
    if (!item || !npc) return;
    // What an NPC offers is its own item, so it is used as that NPC: a picked world or compendium item is copied onto it.
    let own = item.parent === npc ? item : null;
    if (!own) {
      const src = item.toObject();
      delete src._id;
      [own] = await npc.createEmbeddedDocuments("Item", [{ ...src, flags: { ...src.flags, [MODULE_ID]: { ...src.flags?.[MODULE_ID], origin: item.uuid } } }]).catch(() => [null]);
      if (!own) return notices.warn(L("BUXA.PartyPeople.CopyFailed"));
    }
    await edit((x) => P.addSlot(x, st.sub, npc.uuid, own.uuid));
  }

  function wire(sheet) {
    const root = sheet.element;
    root.addEventListener("click", (e) => {
      const subBtn = e.target.closest("[data-pp-sub]");
      if (subBtn) { sheet.people.sub = subBtn.dataset.ppSub || null; return sheet.render(); }
      const b = e.target.closest("[data-pp]");
      if (b) return act(sheet, b);
      const face = e.target.closest("[data-pp-face]");
      if (face && actorOf(face.dataset.ppFace)?.canOpen) fromUuid(face.dataset.ppFace)?.sheet?.render(true);
      return null;
    });
    root.addEventListener("contextmenu", (e) => { if (e.target.closest(".bxf-pp")) menuFor(sheet, e); });
    root.addEventListener("dragstart", (e) => {
      const pick = e.target.closest("[data-pp-pick]");
      if (!pick) return;
      e.dataTransfer.setData("text/plain", JSON.stringify({ type: "Actor", uuid: pick.dataset.ppPick }));
      e.dataTransfer.effectAllowed = "copy";
    });
    root.addEventListener("dragover", (e) => { if (e.target.closest("[data-pp-group], [data-pp-rows], [data-pp-row]")) e.preventDefault(); });
    root.addEventListener("drop", (e) => { if (e.target.closest(".bxf-pp")) drop(sheet, e); });
    let typing = null;
    // A pending search redraw dies with the window (once: each reopen wires a fresh one).
    sheet.addEventListener?.("close", () => clearTimeout(typing), { once: true });
    root.addEventListener("input", (e) => {
      if (!e.target.matches("[data-pp-find]")) return;
      sheet.people.query = e.target.value;
      clearTimeout(typing);
      typing = setTimeout(() => sheet.render().then(() => { const f = sheet.element.querySelector("[data-pp-find]"); f?.focus(); f?.setSelectionRange(f.value.length, f.value.length); }), 200);
    });
  }

  return { context, wire };
}
