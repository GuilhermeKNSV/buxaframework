import { isTrap, trapsOf } from "../core/mapping/trapdoors.mjs";
import { AuthorityRejection } from "../services/authority.mjs";

export const TRAP_OP = "map.trapdoor";
/**
 * Trapdoors in play: the same button a Foundry door has, on every trapdoor of the floor in view. A click opens or closes it; a
 * player's click is carried out by the GM, who checks it again. deps: { env, authority, notify, L }
 */
export function createTrapdoors({ env, authority, notify, L }) {
  let traps = null, shown = new Map(); // region id → control
  const icon = (open) => env.foundry.canvas.getTexture(env.CONFIG.controlIcons[open ? "doorOpen" : "doorClosed"]);
  const mayPlay = (user) => user.isGM || (user.can("WALL_DOORS") && !env.game.paused);

  async function click(id, open) {
    const scene = env.canvas.scene;
    if (!mayPlay(env.game.user)) { if (env.game.paused) env.ui.notifications.warn("GAME.PausedWarning", { localize: true }); return; }
    const res = await authority.request(TRAP_OP, { scene: scene.id, id, open });
    if (!res.ok) notify("warn", L(res.error === "no-gm" ? "BUXA.Mapping.Trap.NoGM" : "BUXA.Mapping.Trap.Failed"));
  }

  function control(trap) {
    const { PIXI } = env, s = env.canvas.dimensions.uiScale, c = new PIXI.Container();
    const xs = trap.points.filter((_, i) => !(i % 2)), ys = trap.points.filter((_, i) => i % 2);
    const mid = { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
    const edge = c.addChild(new PIXI.Graphics()), sprite = c.addChild(new PIXI.Sprite(icon(trap.open)));
    edge.lineStyle(2 * s, 0xff5500, 0.8).drawPolygon(trap.points.map((v, i) => v - (i % 2 ? mid.y : mid.x)));
    edge.visible = false;
    sprite.anchor.set(0.5);
    sprite.width = sprite.height = 40 * s;
    sprite.alpha = 0.6;
    c.position.set(mid.x, mid.y);
    c.eventMode = "static";
    c.cursor = "pointer";
    c.interactiveChildren = false;
    c.hitArea = new PIXI.Rectangle(-22 * s, -22 * s, 44 * s, 44 * s);
    // Foundry asks every door button this after each change of sight.
    Object.defineProperty(c, "isVisible", { get: () => (env.game.user.isGM || trap.all) && (!env.canvas.visibility.tokenVision || env.canvas.visibility.testVisibility(mid, { tolerance: 0, object: c })) });
    const over = (on) => () => { edge.visible = on; sprite.alpha = on ? 1 : 0.6; };
    c.on("pointerover", over(true)).on("pointerout", over(false)).on("pointerdown", (e) => { if (e.button !== 0) return; e.stopPropagation(); click(trap.id, !trap.open).catch((err) => env.console.error("Buxa | trapdoor", err)); });
    return c;
  }
  function draw() {
    const doors = env.canvas?.controls?.doors, scene = env.canvas?.scene;
    for (const c of shown.values()) if (!c.destroyed) c.destroy({ children: true });
    shown = new Map();
    if (!doors || !scene || !env.canvas.ready) return;
    for (const t of trapsOf(scene._source)) {
      if (t.level !== env.canvas.level?.id) continue;
      const c = doors.addChild(control(t));
      c.visible = c.isVisible;
      shown.set(t.id, c);
    }
  }

  async function answer({ payload, senderId }) {
    const user = env.game.users.get(senderId), scene = env.game.scenes.get(payload?.scene), d = scene?.regions.get(payload?.id)?._source;
    if (!user || !isTrap(d) || typeof payload.open !== "boolean") throw new AuthorityRejection("gone");
    if (!user.isGM && (d.flags.buxaframework.mapping.who === "gm" || !mayPlay(user) || user.viewedScene !== scene.id)) throw new AuthorityRejection("not-allowed");
    await traps.set(scene, payload.id, payload.open);
    return { open: payload.open };
  }

  /** service: services/map-traps */
  function mount(service) {
    traps = service;
    authority.register(TRAP_OP, answer);
    env.Hooks.on("canvasReady", draw);
    for (const n of ["createRegion", "updateRegion", "deleteRegion"]) env.Hooks.on(n, (doc, ...rest) => {
      if (!isTrap(doc._source)) return;
      if (doc.parent === env.canvas?.scene) draw();
      const state = n === "updateRegion" && rest[0]?.flags?.buxaframework?.mapping?.state, src = state && env.CONFIG.Wall.doorSounds.woodBasic?.[state === "open" ? "open" : "close"];
      if (src && doc.parent === env.canvas?.scene) env.foundry.audio.AudioHelper.play({ src, volume: 0.8, channel: "environment" }, false);
      // Deleted outside the editor: the floor closes again.
      if (n === "deleteRegion" && rest[1] === env.game.user.id && env.game.user.isGM) env.setTimeout(() => { if (env.game.scenes.has(doc.parent.id)) service.refit(doc.parent).catch((err) => env.console.error("Buxa | trapdoor", err)); }, 250);
    });
  }
  return { mount };
}
