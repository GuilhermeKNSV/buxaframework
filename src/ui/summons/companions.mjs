import { MODULE_ID } from "../../data/module.mjs";
import { readCompanions, addCompanion, dropCompanion, mayCommand, companionRow, tokenCorner, COMPANIONS_MAX } from "../../core/summons/companions.mjs";
import { shownHp } from "../combat/shown-hp.mjs";
import { openItemMenu } from "../base/item-menu.mjs";
import { notices } from "../base/notices.mjs";

/**
 * Bound summons (owner 2026-12-13): the Summons space under Skills on a character's Inventory tab.
 * - The GM drops an actor there: a copy is made, bound to the character (flag boundTo), owned by its players, its
 *   prototype token linked so the token and the sheet are the same creature (points spent on the sheet stay).
 * - Its owner clicks it to open its sheet, drags it onto the map to call it (the GM places the token; players can't
 *   create tokens). If the character is in a started fight on that scene, the summon joins it and rolls initiative.
 * - "Back to inventory" (its row's right-click, or its token card) takes its token and combat entry away.
 * - While it is on a map its row is greyed and can't be dragged. Each row shows its HP and what is on it.
 * Verified V14: ActorSheetV2#_onDropActor (client/applications/sheets/actor-sheet.mjs:327), Actor#getTokenDocument,
 * Scene#createEmbeddedDocuments("Token"), Combat#createEmbeddedDocuments("Combatant"), Combat#rollInitiative (core,
 * not dnd5e's grouped one).
 * deps: { env, authority, progression, gateway }
 */
export function createCompanions({ env, authority, progression, gateway }) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const isGM = () => env.game.user?.isGM === true;
  const listOf = (actor) => readCompanions(actor?._source?.flags?.[MODULE_ID]?.companions).list;
  const boundOf = (actor) => actor?._source?.flags?.[MODULE_ID]?.boundTo ?? null;
  const fromSync = (u) => { try { return env.foundry.utils.fromUuidSync(u); } catch { return null; } };
  const tokensOf = (actor) => (env.game.scenes?.contents ?? []).flatMap((s) => [...s.tokens].filter((t) => t.actorId === actor.id));
  const onMap = (actor) => tokensOf(actor).length > 0;
  const why = (r) => L(`BUXA.Cmp.Why.${r?.result?.reason ?? r?.reason ?? (r?.ok ? "failed" : "no-gm")}`);

  // ── The space on the sheet ─────────────────────────────────────────────────────────────────
  function context(actor) {
    if (actor?.type !== "character") return null;
    const rows = listOf(actor).map(fromSync).filter(Boolean).map((a) => companionRow({
      uuid: a.uuid, name: a.name, img: a.img, hp: shownHp(a, progression),
      statuses: [...(a.effects ?? [])].filter((e) => !e.disabled && !e.isSuppressed).map((e) => e.name), out: onMap(a)
    }));
    // Hidden until there is a summon; the GM sees an empty space to drop one into.
    if (!rows.length && !isGM()) return null;
    return { rows, gm: isGM() };
  }

  async function bind(character, actor) {
    if (!isGM() || !actor || actor.uuid === character.uuid || character.type !== "character") return false;
    const list = listOf(character);
    if (list.includes(actor.uuid)) return true;
    if (list.length >= COMPANIONS_MAX) { notices.warn(L("BUXA.Cmp.Why.full")); return true; }
    const data = actor.toObject();
    delete data._id;
    const owners = (env.game.users?.contents ?? []).filter((u) => !u.isGM && character.testUserPermission(u, "OWNER"));
    data.ownership = { default: 0, ...Object.fromEntries(owners.map((u) => [u.id, 3])) };
    data.flags = { ...(data.flags ?? {}), [MODULE_ID]: { ...(data.flags?.[MODULE_ID] ?? {}), boundTo: character.uuid } };
    data.prototypeToken = { ...(data.prototypeToken ?? {}), actorLink: true, disposition: 1 };
    const copy = await env.CONFIG.Actor.documentClass.create(data);
    if (!copy) return true;
    await gateway.updateFlag(character, "companions", (cur) => addCompanion(cur, copy.uuid), { context: { action: "companion-bind" } });
    notices.info(F("BUXA.Cmp.Bound", { name: copy.name, who: character.name }));
    return true;
  }

  async function unbind(character, uuid) {
    if (!isGM()) return;
    await gateway.updateFlag(character, "companions", (cur) => dropCompanion(cur, uuid), { context: { action: "companion-unbind" } });
    const a = fromSync(uuid);
    if (a) await a.update({ [`flags.${MODULE_ID}.-=boundTo`]: null }).catch(() => {});
  }

  async function call(character, uuid, point) {
    const scene = env.canvas?.scene;
    if (!scene) return;
    const r = await authority?.request?.("companion.call", { character: character.uuid, uuid, sceneId: scene.id, point }).catch(() => null);
    if (!r?.ok || r.result?.ok === false) notices.warn(why(r));
  }

  async function home(actor) {
    const r = await authority?.request?.("companion.home", { uuid: actor.uuid }).catch(() => null);
    if (!r?.ok || r.result?.ok === false) notices.warn(why(r));
  }

  // ── Drag a row onto the map ────────────────────────────────────────────────────────────────
  function dragRow(sheet, row, e) {
    const start = { x: e.clientX, y: e.clientY };
    let ghost = null;
    let tucked = null;
    let timer = 0;
    const win = sheet.element;
    const board = () => env.document.getElementById("board");
    const move = (ev) => {
      if (!ghost) {
        if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 5) return;
        ghost = env.document.createElement("div");
        ghost.className = "bxf bxf-cmp-ghost";
        ghost.innerHTML = `<img src="${row.querySelector("img")?.getAttribute("src") ?? ""}" alt="">`;
        env.document.body.append(ghost);
      }
      ghost.style.left = `${ev.clientX}px`;
      ghost.style.top = `${ev.clientY}px`;
      // As items (owner 2026-12-13): held over the map for a second, the window steps aside.
      const over = env.document.elementFromPoint(ev.clientX, ev.clientY);
      if (over === board() && !timer && !tucked) timer = setTimeout(() => { win.classList.add("bxf-tucked"); tucked = win; }, 1000);
      if (over !== board() && timer) { clearTimeout(timer); timer = 0; }
    };
    const up = (ev) => {
      env.document.removeEventListener("pointermove", move, true);
      env.document.removeEventListener("pointerup", up, true);
      clearTimeout(timer);
      const over = env.document.elementFromPoint(ev.clientX, ev.clientY);
      if (tucked) { tucked.classList.remove("bxf-tucked"); tucked.classList.add("bxf-untucked"); setTimeout(() => tucked.classList.remove("bxf-untucked"), 220); }
      if (!ghost) return void fromSync(row.dataset.cmp)?.sheet?.render({ force: true });
      ghost.remove();
      if (over !== board() || !env.canvas?.ready) return;
      call(sheet.actor, row.dataset.cmp, env.canvas.canvasCoordinatesFromClient({ x: ev.clientX, y: ev.clientY }));
    };
    env.document.addEventListener("pointermove", move, true);
    env.document.addEventListener("pointerup", up, true);
  }

  function wire(sheet) {
    const root = sheet.element;
    sheet.bxfScope.listen(root, "pointerdown", (e) => {
      const row = e.button === 0 ? e.target.closest?.("[data-cmp]") : null;
      if (!row) return;
      e.preventDefault();
      if (row.classList.contains("is-out")) return void fromSync(row.dataset.cmp)?.sheet?.render({ force: true });
      dragRow(sheet, row, e);
    });
    sheet.bxfScope.listen(root, "contextmenu", async (e) => {
      const row = e.target.closest?.("[data-cmp]");
      if (!row) return;
      e.preventDefault();
      const a = fromSync(row.dataset.cmp);
      if (!a) return;
      const out = onMap(a);
      const key = await openItemMenu({ doc: env.document, anchor: row, title: a.name, subtitle: L(out ? "BUXA.Cmp.Out" : "BUXA.Cmp.Ready"), entries: [
        { key: "open", icon: "open", label: L("BUXA.Inv.Menu.Open"), detail: L("BUXA.Cmp.OpenDetail") },
        ...(out ? [{ key: "home", icon: "unequip", label: L("BUXA.Cmp.Home"), detail: L("BUXA.Cmp.HomeDetail") }] : []),
        ...(isGM() ? [{ key: "unbind", icon: "drop", label: L("BUXA.Cmp.Unbind"), detail: F("BUXA.Cmp.UnbindDetail", { who: sheet.actor.name }) }] : [])
      ] });
      if (key === "open") a.sheet?.render({ force: true });
      if (key === "home") home(a);
      if (key === "unbind") unbind(sheet.actor, a.uuid);
    });
  }

  /** An actor dropped on the sheet: into the Summons space (GM) → bound. Returns true when it was handled. */
  async function dropActor(sheet, event, actor) {
    if (!event?.target?.closest?.("[data-bxf-cmp]")) return false;
    if (!isGM()) { notices.warn(L("BUXA.Cmp.Why.gm-only")); return true; }
    return bind(sheet.actor, actor);
  }

  // ── The GM does the placing ────────────────────────────────────────────────────────────────
  function register() {
    authority?.register?.("companion.call", async ({ payload, senderId }) => {
      const user = env.game.users.get(senderId);
      const character = await env.foundry.utils.fromUuid(payload.character);
      const comp = await env.foundry.utils.fromUuid(payload.uuid);
      const scene = env.game.scenes.get(payload.sceneId);
      if (!user || !character || !comp || !scene || !listOf(character).includes(comp.uuid)) throw new Error("not-allowed");
      if (!mayCommand({ isGM: user.isGM, ownsCompanion: comp.testUserPermission(user, "OWNER"), boundTo: boundOf(comp), character: character.uuid })) throw new Error("not-allowed");
      if (onMap(comp)) return { ok: false, reason: "out" };
      const p = payload.point ?? {};
      if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) return { ok: false, reason: "failed" };
      const proto = comp.prototypeToken ?? {};
      const at = tokenCorner(p, { size: scene.grid.size, w: proto.width ?? 1, h: proto.height ?? 1 });
      const td = await comp.getTokenDocument({ x: at.x, y: at.y, actorLink: true, hidden: false });
      const [token] = await scene.createEmbeddedDocuments("Token", [td.toObject()]);
      // The summoner is fighting here: the summon joins and rolls its own initiative.
      const combat = (env.game.combats?.contents ?? []).find((c) => c.started && (!c.scene || c.scene.id === scene.id) && c.combatants.some((x) => x.actorId === character.id));
      if (combat && token) {
        const [cb] = await combat.createEmbeddedDocuments("Combatant", [{ tokenId: token.id, sceneId: scene.id, actorId: comp.id }]);
        if (cb) await env.foundry.documents.Combat.prototype.rollInitiative.call(combat, [cb.id]).catch(() => {});
      }
      return { ok: true, joined: Boolean(combat) };
    });
    authority?.register?.("companion.home", async ({ payload, senderId }) => {
      const user = env.game.users.get(senderId);
      const comp = await env.foundry.utils.fromUuid(payload.uuid);
      const bound = boundOf(comp);
      if (!user || !comp || !mayCommand({ isGM: user.isGM, ownsCompanion: comp.testUserPermission(user, "OWNER"), boundTo: bound, character: bound })) throw new Error("not-allowed");
      for (const combat of env.game.combats?.contents ?? []) {
        const ids = combat.combatants.filter((c) => c.actorId === comp.id).map((c) => c.id);
        if (ids.length) await combat.deleteEmbeddedDocuments("Combatant", ids);
      }
      for (const scene of env.game.scenes?.contents ?? []) {
        const ids = [...scene.tokens].filter((t) => t.actorId === comp.id).map((t) => t.id);
        if (ids.length) await scene.deleteEmbeddedDocuments("Token", ids);
      }
      return { ok: true };
    });
    // The summoner's sheet follows its summons (on a map or not, HP, effects).
    const redraw = (actor) => {
      const ch = fromSync(boundOf(actor));
      if (ch?.sheet?.rendered) ch.sheet.render();
    };
    env.Hooks.on("createToken", (t) => redraw(t.actor));
    env.Hooks.on("deleteToken", (t) => redraw(env.game.actors.get(t.actorId)));
    env.Hooks.on("updateActor", (a) => redraw(a));
    for (const h of ["createActiveEffect", "deleteActiveEffect", "updateActiveEffect"]) env.Hooks.on(h, (e) => redraw(e.parent));
  }

  return { context, wire, dropActor, bind, unbind, call, home, register, isCompanion: (a) => Boolean(boundOf(a)), onMap };
}
