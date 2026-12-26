import { MODULE_ID } from "../../data/module.mjs";
import { stillOf } from "../../core/media/still.mjs";
import { shownHp } from "../combat/shown-hp.mjs";
import { openItemMenu } from "../base/item-menu.mjs";
import { stripView, stripPlace } from "./player-strip-context.mjs";

/**
 * The player strip (owner 2026-12-24): the players' characters over the Party button, top to bottom, with their
 * resources. A click goes to the token on the map, a double click opens the sheet, a character who is not on this scene
 * is grey and is dragged onto the map. It is fixed to the screen: panning or zooming the map never moves it, and the GM
 * drawer opens over it.
 * deps: { env, registry, progression, above: how many buttons stand between it and the players list }
 */
const WIDTH = 216;
const DRAWS = ["createActor", "updateActor", "deleteActor", "createToken", "updateToken", "deleteToken", "canvasReady", "canvasTearDown", "controlToken", "updateCombat", "deleteCombat", "createCombat",
  "createActiveEffect", "updateActiveEffect", "deleteActiveEffect", "createItem", "updateItem", "deleteItem", "updateScene", "updateUser"];

export function installPlayerStrip({ env, registry, progression, above = 2 }) {
  const doc = env.document;
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const root = doc.createElement("section");
  root.className = "bxf bxf-ps";
  root.setAttribute("aria-label", L("BUXA.PlayerStrip.Title"));
  root.innerHTML = `<div class="bxf-ps__head"><button type="button" class="bxf-ps__fold"><b></b><i class="fa-solid fa-caret-down" inert></i></button><button type="button" class="bxf-ps__small"><i class="fa-solid" inert></i></button><button type="button" class="bxf-ps__back"></button></div><ol class="bxf-ps__rows"></ol>`;
  root.querySelector(".bxf-ps__fold b").textContent = L("BUXA.PlayerStrip.Title");
  const list = root.querySelector("ol");
  const fold = root.querySelector(".bxf-ps__fold");
  const back = root.querySelector(".bxf-ps__back");
  const small = root.querySelector(".bxf-ps__small");
  small.setAttribute("aria-label", L("BUXA.PlayerStrip.Small"));
  doc.body.append(root);

  const wanted = () => { const who = registry.get("playerStrip"); return who === "all" || (who !== "off" && env.game?.user?.isGM === true); };
  const memory = () => ({ open: true, small: false, hidden: [], ...registry.get("playerStripView") });
  const remember = async (patch) => { await registry.set("playerStripView", { ...memory(), ...patch }); draw(); };

  const actorOf = (id) => env.game.actors?.get(id) ?? null;
  const mine = (t) => env.game.user.isGM || t.isOwner || !t.hidden;
  /** Its token on a scene (the one the character itself moves first). A token this user may not see is not told. */
  const tokenOn = (scene, id) => { const all = (scene?.tokens ?? []).filter?.((t) => t.actorId === id && mine(t)) ?? []; return all.find((t) => t.actorLink) ?? all[0] ?? null; };

  function bars(actor) {
    const hp = shownHp(actor, progression);
    const out = hp ? [{ id: hp.id ?? "hp", label: L("BUXA.Carousel.Hp"), value: hp.value, max: hp.max, hp: true, color: "var(--bxf-valid)" }] : [];
    try {
      const st = progression.state(actor);
      const look = (id) => st.cfg.resources.find((d) => d.id === id);
      if (hp && look(hp.id)?.color) Object.assign(out[0], { color: look(hp.id).color, label: look(hp.id).label ?? out[0].label });
      for (const r of st.resources) if (r.id !== hp?.id) out.push({ id: r.id, label: r.label, value: r.value, max: r.max, color: look(r.id)?.color ?? "var(--bxf-accent)" });
    } catch { /* an actor Buxa cannot read shows HP only */ }
    return out;
  }

  function people() {
    const user = env.game.user;
    const scene = env.canvas?.ready ? env.canvas.scene : null;
    const acting = env.game.combat?.started ? env.game.combat.combatant?.actorId : null;
    return [...(env.game.actors ?? [])].filter((a) => a.type === "character" && a.hasPlayerOwner).map((a) => {
      const token = tokenOn(scene, a.id);
      const other = token || !user.isGM ? null : env.game.scenes.find((s) => s !== scene && tokenOn(s, a.id));
      const sees = user.isGM || a.testUserPermission(user, "OBSERVER");
      return {
        id: a.id, name: a.name, img: stillOf(token?.texture?.src, a.img), here: Boolean(token), elsewhere: other?.name ?? "", turn: acting === a.id,
        selected: token?.object?.controlled === true, canOpen: sees, canPlace: Boolean(scene) && (user.isGM || (a.isOwner && user.can("TOKEN_CREATE"))), showBars: sees, bars: sees ? bars(a) : []
      };
    });
  }

  // --- Drawing: a row keeps its element, so a bar slides to its new value and a drag is never cut -------------------
  const el = (tag, cls) => { const n = doc.createElement(tag); n.className = cls; return n; };
  function rowOf(r) {
    const li = el("li", "bxf-ps__row");
    li.dataset.actor = r.id;
    li.tabIndex = 0;
    li.setAttribute("role", "button");
    li.innerHTML = `<img alt="" draggable="false"><div class="bxf-ps__body"><div class="bxf-ps__name"><b></b><small></small></div></div>`;
    return li;
  }
  function fill(li, r) {
    li.classList.toggle("is-away", !r.here);
    li.classList.toggle("is-turn", r.turn);
    li.classList.toggle("is-picked", r.selected);
    li.classList.toggle("is-down", r.down);
    li.draggable = r.drag;
    const img = li.querySelector("img");
    if (img.getAttribute("src") !== r.img) img.src = r.img;
    li.querySelector("b").textContent = r.name;
    li.querySelector("small").textContent = r.where;
    const body = li.querySelector(".bxf-ps__body");
    const old = new Map([...body.querySelectorAll(".bxf-ps__bar")].map((n) => [n.dataset.bar, n]));
    for (const b of r.bars) {
      let n = old.get(b.id);
      if (!n) { n = el("div", "bxf-ps__bar"); n.dataset.bar = b.id; n.innerHTML = "<u></u><span></span><i></i>"; }
      old.delete(b.id);
      n.classList.toggle("is-hp", b.hp);
      n.style.setProperty("--b", b.color);
      n.querySelector("u").style.transform = `scaleX(${b.share})`;
      n.querySelector("span").textContent = b.label;
      n.querySelector("i").textContent = b.text;
      body.append(n);
    }
    for (const n of old.values()) n.remove();
  }

  let frame = 0;
  function paint() {
    frame = 0;
    root.hidden = !wanted();
    if (root.hidden) return;
    const mem = memory();
    const v = stripView(people(), { hidden: mem.hidden });
    root.hidden = !v.rows.length && !v.hidden;
    root.classList.toggle("is-folded", !mem.open);
    root.classList.toggle("is-small", mem.small);
    fold.setAttribute("aria-expanded", String(mem.open));
    small.hidden = !mem.open;
    small.setAttribute("aria-pressed", String(mem.small));
    small.firstElementChild.className = `fa-solid ${mem.small ? "fa-expand" : "fa-compress"}`;
    back.hidden = !mem.open || mem.small || !v.hidden;
    back.textContent = F("BUXA.PlayerStrip.Hidden", { n: v.hidden });
    const old = new Map([...list.children].map((n) => [n.dataset.actor, n]));
    v.rows.forEach((r, i) => {
      const li = old.get(r.id) ?? rowOf(r);
      old.delete(r.id);
      fill(li, r);
      if (list.children[i] !== li) list.insertBefore(li, list.children[i] ?? null);
    });
    for (const n of old.values()) n.remove();
    place();
  }
  function draw() { frame ||= env.requestAnimationFrame(() => { try { paint(); } catch (error) { console.error(`${MODULE_ID} | player strip`, error); } }); }

  // --- Place: over the Party button, following the players list -----------------------------------------------------
  let watched = null;
  const ro = env.ResizeObserver ? new env.ResizeObserver(() => place()) : null;
  function place() {
    const players = doc.getElementById("players");
    if (players && players !== watched) { ro?.disconnect(); ro?.observe(players); watched = players; }
    // Foundry's own box is as tall as the screen; what counts is where its last button ends.
    const ends = [...doc.querySelectorAll("#scene-controls button")].map((b) => b.getBoundingClientRect()).filter((r) => r.width && r.left < WIDTH + 40);
    const tools = ends.length ? { left: Math.min(...ends.map((r) => r.left)), right: Math.max(...ends.map((r) => r.right)), bottom: Math.max(...ends.map((r) => r.bottom)), height: 1 } : null;
    const at = stripPlace({ list: players?.getBoundingClientRect(), tools, buttons: (30 + 8) * above + 8, height: env.innerHeight, width: WIDTH });
    root.classList.toggle("is-lost", !at);
    if (!at) return;
    root.style.left = `${at.left}px`;
    root.style.bottom = `${at.bottom}px`;
    root.style.maxHeight = `${at.room}px`;
  }

  // --- Hands --------------------------------------------------------------------------------------------------------
  const rowAt = (e) => e.target.closest?.(".bxf-ps__row");
  function go(id) {
    const token = tokenOn(env.canvas?.scene, id);
    if (!token?.object) return;
    const c = token.object.center;
    env.canvas.animatePan({ x: c.x, y: c.y, duration: 250 });
    if (token.isOwner) token.object.control({ releaseOthers: true });
  }
  const sheet = (id) => { const a = actorOf(id); if (a?.testUserPermission(env.game.user, "LIMITED")) a.sheet?.render(true); };
  list.addEventListener("click", (e) => { const r = rowAt(e); if (r && e.detail < 2) go(r.dataset.actor); });
  list.addEventListener("dblclick", (e) => { const r = rowAt(e); if (r) sheet(r.dataset.actor); });
  list.addEventListener("keydown", (e) => {
    const r = rowAt(e);
    if (!r || !["Enter", " "].includes(e.key)) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.key === "Enter") sheet(r.dataset.actor); else go(r.dataset.actor);
  });
  list.addEventListener("dragstart", (e) => {
    const a = actorOf(rowAt(e)?.dataset.actor);
    if (!a) return;
    e.dataTransfer.setData("text/plain", JSON.stringify({ type: "Actor", uuid: a.uuid }));
    e.dataTransfer.effectAllowed = "copy";
    const img = rowAt(e).querySelector("img");
    e.dataTransfer.setDragImage?.(img, img.offsetWidth / 2, img.offsetHeight / 2);
  });
  list.addEventListener("contextmenu", async (e) => {
    const r = rowAt(e);
    if (!r) return;
    e.preventDefault();
    const a = actorOf(r.dataset.actor);
    const k = await openItemMenu({ doc, anchor: r, title: a?.name ?? "", entries: [{ key: "sheet", label: L("BUXA.PlayerStrip.Sheet") }, { key: "hide", label: L("BUXA.PlayerStrip.Hide") }] });
    if (k === "sheet") sheet(a.id);
    if (k === "hide") await remember({ hidden: [...new Set([...memory().hidden, a.id])] });
  });
  fold.addEventListener("click", () => remember({ open: !memory().open }));
  back.addEventListener("click", () => remember({ hidden: [] }));
  small.addEventListener("click", () => remember({ small: !memory().small }));
  // The map must not zoom while the pointer scrolls a long list.
  root.addEventListener("wheel", (e) => e.stopPropagation(), { passive: true });

  for (const h of DRAWS) env.Hooks.on(h, draw);
  for (const h of ["renderPlayers", "renderSceneControls"]) env.Hooks.on(h, () => env.requestAnimationFrame(place));
  env.addEventListener?.("resize", place);
  draw();
  return { draw, place, element: root };
}
