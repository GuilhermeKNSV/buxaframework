import { isPicture, readSummoned } from "../core/summons/summon.mjs";
import { poseRect, poseToken, movePose, stackOf, whoseClick } from "../core/summons/pose.mjs";

const MODULE = "buxaframework";
/** How painted a pixel has to be to count as the picture (0..1). */
const PAINTED = 0.2;

/**
 * Picture summons on the map (owner 2026-12-23, "like a Stand"): a summon drawn on its summoner's token, the host.
 * - Its token is drawn from its pose (core/summons/pose) and stays glued to the host on every client, mid-move too; the
 *   active GM writes the same place into its document once the host has settled.
 * - A click belongs to what is painted under it: the picture's visible shape is the summon, the rest is the host.
 *   A picture behind gives way to the host's own pixels; its hover and selection show as an outline, not a square.
 * - Dragging the picture moves it around the host (its owner or the GM) and never moves either token.
 * - It is seen whenever its host is seen; a host taken through a door to another map brings its pictures along.
 * Verified V14: Token#_applyRenderFlags / _refreshShape (hitArea) / _refreshPosition / isVisible, placeable drag
 * callbacks (_canDrag, _canDragLeftStart, _initializeDragLeft, _onDragLeft*, _finalizeDragLeft),
 * PrimarySpriteMesh#containsCanvasPoint, OutlineOverlayFilter, TokenDocument movement action "displace".
 * deps: { env, commit(tokenDoc, pose), onGone(tokenDoc) }
 */
export function createSummonPictures({ env, commit, onGone = () => {} }) {
  const live = new Map(); // token id → the pose being dragged or resized, not saved yet
  let index = null; // host token id → [picture token documents]; rebuilt when tokens change
  let drag = null; // { id, pose, from }

  const summonedOf = (d) => readSummoned(d?._source?.flags?.[MODULE]?.summoned);
  const poseOf = (d) => live.get(d.id) ?? summonedOf(d)?.image ?? null;
  function hostOf(d) {
    const s = summonedOf(d);
    const tokens = d?.parent?.tokens;
    if (!s || !tokens) return null;
    return tokens.get?.(s.byToken) ?? [...tokens].find((t) => t.id !== d.id && t.actor?.uuid === s.by) ?? null;
  }
  function picturesOf(hostId) {
    if (!index) {
      index = new Map();
      for (const t of env.canvas?.scene?.tokens ?? []) {
        if (!isPicture(t)) continue;
        const h = hostOf(t);
        if (h) index.set(h.id, [...(index.get(h.id) ?? []), t]);
      }
    }
    return index.get(hostId) ?? [];
  }
  const boxOf = (d) => { const s = d.getSize(); return { x: d.x, y: d.y, w: s.width, h: s.height, elevation: d.elevation, sort: d.sort }; };
  const drawn = (token) => isPicture(token?.document) && !token.isPreview;

  // ── Drawing ────────────────────────────────────────────────────────────────────────────────
  /** Puts the picture's (prepared) document on its pose. → true when it moved or changed size. */
  function place(token) {
    const d = token.document;
    const host = hostOf(d);
    const pose = poseOf(d);
    if (!host || !pose) return false;
    const to = poseToken(pose, boxOf(host), d.parent.grid.size);
    const flip = (pose.flip ? -1 : 1) * Math.abs(d.texture.scaleX || 1);
    const changed = Object.keys(to).some((k) => d[k] !== to[k]) || d.texture.scaleX !== flip;
    if (changed) { Object.assign(d, to); d.texture.scaleX = flip; }
    return changed;
  }

  const ALL = ["refreshPosition", "refreshSize", "refreshMesh", "refreshShape", "refreshState", "refreshElevation", "refreshVisibility"];
  function follow(host) {
    for (const t of picturesOf(host.id)) {
      const token = t.object;
      if (!token || token.destroyed) continue;
      token.renderFlags.set({ refreshPosition: true, refreshVisibility: true });
      token.applyRenderFlags();
    }
  }

  let accent = null;
  function accentColor() {
    if (accent) return accent;
    const el = env.document.createElement("div");
    el.className = "bxf";
    el.style.color = "var(--bxf-accent)";
    env.document.body.append(el);
    accent = new env.PIXI.Color(env.getComputedStyle(el).color);
    el.remove();
    return accent;
  }
  /** Its hover and selection: the picture's own outline (Foundry draws a square). */
  function outline(token) {
    const on = !token.document.isSecret && (token.controlled || token.hover || token.layer.highlightObjects);
    token.border.visible = false;
    if (token.controlled) token.nameplate.visible = false; // the bar is there, and names it by whose it is
    token.tooltip.visible = false; // its elevation is the host's, already written there
    let o = token.bxfOutline;
    if (!on) { if (o) o.visible = false; return; }
    if (!o || o.destroyed || o.texture !== token.texture) {
      o?.destroy();
      if (!token.texture?.valid) return;
      o = token.bxfOutline = new env.PIXI.Sprite(token.texture);
      const { OutlineOverlayFilter } = env.foundry.canvas.rendering.filters;
      const [r, g, b] = accentColor().toArray();
      const f = OutlineOverlayFilter.create({ outlineColor: [r, g, b, 1], knockout: true, wave: false });
      f.animated = false;
      o.filters = [f];
      o.anchor.set(0.5);
      o.eventMode = "none";
      token.addChild(o);
    }
    const { width, height } = token.document.getSize();
    o.visible = true;
    o.position.set(width / 2, height / 2);
    o.scale.set((width / token.texture.width) * Math.sign(token.document.texture.scaleX || 1), height / token.texture.height);
  }

  // ── Whose click ────────────────────────────────────────────────────────────────────────────
  const painted = (token, point) => Boolean(token?.visible && token.mesh?.containsCanvasPoint?.(point, PAINTED));
  /** The token a point of the map belongs to, between a host and its pictures. → token id | null */
  function ownerAt(host, point) {
    const pictures = picturesOf(host.id);
    const order = stackOf(host.id, pictures.map((t) => ({ id: t.id, behind: poseOf(t)?.behind === true })));
    const get = (id) => env.canvas.tokens.get(id);
    return whoseClick(order, host.id, (id) => painted(get(id), point), Boolean(host.shape?.contains(point.x - host.document.x, point.y - host.document.y)));
  }
  function setHitArea(token) {
    if (drawn(token)) {
      const host = hostOf(token.document)?.object;
      if (host) token.hitArea = { contains: (x, y) => ownerAt(host, { x: x + token.document.x, y: y + token.document.y }) === token.id };
    } else if (picturesOf(token.id).length && !token.isPreview) {
      token.hitArea = { contains: (x, y) => ownerAt(token, { x: x + token.document.x, y: y + token.document.y }) === token.id };
    }
  }

  // ── Moving it around the host ──────────────────────────────────────────────────────────────
  const mayPose = (token) => drawn(token) && (env.game.user.isGM || token.document.isOwner);
  function show(token, pose) {
    live.set(token.id, pose);
    token.renderFlags.set({ refreshPosition: true });
    token.applyRenderFlags();
  }
  /** Saves the pose shown now (or drops it): the drag and the corner handles end here. */
  async function keep(token, save = true) {
    const pose = live.get(token.id);
    if (save && pose) await Promise.resolve(commit(token.document, pose)).catch((err) => env.console?.warn?.("Buxa | summon place not saved", err));
    live.delete(token.id);
    if (!token.destroyed) token.renderFlags.set({ refreshPosition: true });
  }

  function wrap(proto) {
    const around = (name, fn) => { const original = proto[name]; proto[name] = function (...a) { return fn.call(this, original, a); }; };
    around("_applyRenderFlags", function (original, [flags]) {
      if (drawn(this) && place(this)) for (const f of ALL) flags[f] = true;
      original.call(this, flags);
      if (drawn(this)) outline(this);
      else if (!this.isPreview && (flags.refreshPosition || flags.refreshSize || flags.refreshElevation || flags.refreshVisibility || flags.refreshState)) follow(this);
    });
    around("_refreshShape", function (original, a) { original.apply(this, a); setHitArea(this); });
    around("_canDrag", function (original, a) { return drawn(this) ? this.controlled && mayPose(this) && env.game.activeTool === "select" : original.apply(this, a); });
    // Only the picture under the mouse is dragged: selected along with other tokens, it stays out of their move.
    around("_canDragLeftStart", function (original, a) { return drawn(this) ? mayPose(this) && a[1]?.interactionData?.object === this : original.apply(this, a); });
    around("_onDragLeftStart", function (original, a) { if (!drawn(this)) return original.apply(this, a); drag = { id: this.id, pose: poseOf(this.document) }; return undefined; });
    around("_initializeDragLeft", function (original, a) { if (!drawn(this)) return original.apply(this, a); a[0].interactionData.clones = []; a[0].interactionData.contexts = {}; return undefined; });
    around("_onDragLeftMove", function (original, a) {
      if (!drawn(this)) return original.apply(this, a);
      const { origin, destination } = a[0].interactionData;
      const host = hostOf(this.document);
      if (drag?.id === this.id && host) show(this, movePose(drag.pose, destination.x - origin.x, destination.y - origin.y, host.getSize().height));
      return undefined;
    });
    around("_onDragLeftDrop", function (original, a) { if (!drawn(this)) return original.apply(this, a); drag = null; keep(this); return undefined; });
    around("_onDragLeftCancel", function (original, a) { if (!drawn(this)) return original.apply(this, a); if (drag) { drag = null; keep(this, false); } return undefined; });
    around("_finalizeDragLeft", function (original, a) { return drawn(this) ? undefined : original.apply(this, a); });
    // Seen whenever its host is seen: its own middle may be past a wall the host stands against.
    const seen = Object.getOwnPropertyDescriptor(proto, "isVisible") ?? Object.getOwnPropertyDescriptor(Object.getPrototypeOf(proto), "isVisible");
    if (seen?.get) Object.defineProperty(proto, "isVisible", { configurable: true, get() {
      const host = drawn(this) ? hostOf(this.document)?.object : null;
      if (!host) return seen.get.call(this);
      this.detectionFilter = null;
      return (env.game.user.isGM || !this.document.hidden) && host.isVisible;
    } });
  }

  // ── Its document (active GM) ───────────────────────────────────────────────────────────────
  const waiting = new Map(); // host uuid → timer
  function settle(hostDoc) {
    if (!env.game.user.isActiveGM || isPicture(hostDoc)) return;
    clearTimeout(waiting.get(hostDoc.uuid));
    waiting.set(hostDoc.uuid, setTimeout(() => { waiting.delete(hostDoc.uuid); write(hostDoc).catch((err) => env.console?.warn?.("Buxa | summon pictures", err)); }, 400));
  }
  async function write(hostDoc) {
    const scene = hostDoc.parent;
    const box = (d) => { const s = d.getSize(d._source); return { x: d._source.x, y: d._source.y, w: s.width, h: s.height, elevation: d._source.elevation, sort: d._source.sort }; };
    const updates = [];
    const movement = {};
    for (const t of [...scene.tokens].filter((x) => isPicture(x) && hostOf(x)?.id === hostDoc.id)) {
      const to = poseToken(summonedOf(t).image, box(hostDoc), scene.grid.size);
      const off = Object.keys(to).filter((k) => Math.abs((t._source[k] ?? 0) - to[k]) > 0.001);
      if (!off.length) continue;
      const { x, y, elevation, width, height, ...rest } = to;
      updates.push({ _id: t.id, ...rest });
      movement[t.id] = { waypoints: [{ x, y, elevation, width, height, action: "displace" }] };
    }
    if (updates.length) await scene.updateEmbeddedDocuments("Token", updates, { movement, animate: false });
  }

  /** The host left this map: its pictures go where it went, or end with it. */
  async function hostGone(hostDoc) {
    const scene = hostDoc.parent;
    const mine = [...scene.tokens].filter((t) => { const s = isPicture(t) ? summonedOf(t) : null; return s && (s.byToken === hostDoc.id || (!s.byToken && !hostOf(t))); });
    if (!mine.length) return;
    const to = [...(env.game.scenes ?? [])].find((s) => s.id !== scene.id && s.tokens.get(hostDoc.id));
    const data = mine.map((t) => t.toObject());
    if (to) {
      await to.createEmbeddedDocuments("Token", data, { keepId: true });
      await scene.deleteEmbeddedDocuments("Token", mine.map((t) => t.id));
      settle(to.tokens.get(hostDoc.id));
    } else for (const t of mine) await onGone(t);
  }

  function start() {
    const proto = env.CONFIG?.Token?.objectClass?.prototype;
    if (!proto?._applyRenderFlags || proto.bxfPictures) return;
    proto.bxfPictures = true;
    wrap(proto);
    const again = (d) => {
      index = null;
      for (const t of new Set([d, hostOf(d)])) { const o = t?.object; if (o && !o.destroyed) o.renderFlags.set({ refreshShape: true, refreshPosition: true, refreshState: true }); }
    };
    // A host that lost its last picture gets its plain square back (_refreshShape sets it again).
    env.Hooks.on("createToken", (d) => { if (isPicture(d)) again(d); else { index = null; settle(d); } });
    env.Hooks.on("updateToken", (d, changes) => {
      if (isPicture(d)) { again(d); if (changes?.flags) settle(hostOf(d) ?? d); } else if (["x", "y", "elevation", "width", "height", "sort"].some((k) => k in (changes ?? {}))) settle(d);
    });
    env.Hooks.on("deleteToken", (d) => {
      const host = isPicture(d) ? hostOf(d) : null;
      index = null;
      if (host) again(host);
      else if (!isPicture(d) && env.game.user.isActiveGM) hostGone(d).catch((err) => env.console?.warn?.("Buxa | summon pictures", err));
    });
    env.Hooks.on("canvasInit", () => { index = null; live.clear(); drag = null; });
    env.Hooks.on("canvasReady", () => { index = null; for (const t of env.canvas.scene?.tokens ?? []) if (isPicture(t)) again(t); });
  }

  return { start, hostOf, poseOf, mayPose, show, keep, isPicture: (t) => isPicture(t?.document ?? t), rectOf: (token) => { const h = hostOf(token.document); const p = poseOf(token.document); return h && p ? poseRect(p, boxOf(h)) : null; } };
}
