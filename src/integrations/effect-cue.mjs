import { MODULE_ID } from "../data/module.mjs";
import { readInstance } from "../core/effects/instances.mjs";
import { faceOnToken } from "../core/effects/token-effects.mjs";
import { HIT_MS, HIT_GAP, HIT_END, HIT_MOST, flightTime, hitFrame, landAt, recoil } from "../core/effects/hit-flight.mjs";

/**
 * What a turn's effects do, shown as it happens (owner 2026-12-24): the effect's count goes down, its number leaps off
 * the icon and smashes into the unit, and on that impact the damage or healing is written. The active GM rolls first and
 * tells every client the numbers; each client draws what its own user may see. Drawn in the map, at one size on the
 * screen. A player who may not read a creature's numbers sees the strike without the figure.
 * deps: { env, tokens (token-effects), hush(tokenId, times, ms) (token-numbers), enemyNumbers() }
 */
const KIND = "effectCue";
const FILL = { harm: 0xff6a6e, help: 0x7fd18e, other: 0x8ab4ff };
const DARK = 0x07090f;
const ABOVE = 1100; // over the tokens and their effects, and every other layer of the interface group

export function createEffectCue({ env, tokens, hush, enemyNumbers }) {
  const channel = `module.${MODULE_ID}`;
  const { PIXI } = env;
  let until = 0;
  const still = () => env.document.documentElement.classList.contains("bxf-reduced-motion") || env.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches === true;

  function numberOf(hit, { readable, img }) {
    const hp = hit.res === "hp";
    const color = !hp ? FILL.other : hit.n < 0 ? FILL.harm : FILL.help;
    const box = new PIXI.Container();
    box.eventMode = "none";
    box.zIndex = ABOVE;
    const burst = new PIXI.Graphics();
    const face = new PIXI.Container();
    box.addChild(burst, face);
    let width = 0;
    if (readable) {
      const text = new env.foundry.canvas.containers.PreciseText(`${hit.n < 0 ? "−" : "+"}${Math.abs(hit.n)}${hp ? "" : ` ${hit.label}`}`, {
        fontFamily: "Barlow Condensed, Arial Narrow, sans-serif", fontWeight: "700", fontSize: hp ? 34 : 24, fill: color, stroke: DARK, strokeThickness: 6, lineJoin: "round"
      });
      text.anchor.set(0.5);
      text.resolution = Math.max(2, env.devicePixelRatio ?? 1) * 1.7;
      face.addChild(text);
      width = text.width;
    } else {
      face.addChild(new PIXI.Graphics().lineStyle(3, DARK).beginFill(color).drawPolygon([0, -13, 13, 0, 0, 13, -13, 0]).endFill());
      width = 26;
    }
    // An effect with no icon on the token (a permanent one) brings its picture along.
    if (img) {
      env.foundry.canvas.loadTexture(img).then((texture) => {
        if (!texture?.valid || face.destroyed) return;
        const art = new PIXI.Sprite(texture);
        art.anchor.set(0.5);
        art.scale.set(22 / Math.max(texture.width, texture.height));
        art.position.x = -width / 2 - 14;
        face.addChild(art);
      }).catch(() => {});
    }
    return { box, face, burst, color };
  }

  function drawBurst(g, u, color) {
    g.clear();
    if (u === null) return;
    const far = 1 - (1 - u) ** 3;
    g.lineStyle(4 * (1 - u), color, 1 - u);
    const r = 12 + 34 * far;
    g.drawPolygon([0, -r, r, 0, 0, r, -r, 0]).lineStyle(0);
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * Math.PI * 2 + 0.4;
      const d = 14 + (30 + (i % 3) * 9) * far;
      const s = 5 * (1 - u);
      g.beginFill(color, 1 - u).drawRect(Math.cos(a) * d - s / 2, Math.sin(a) * d - s / 2, s, s).endFill();
    }
  }

  /** One number from its effect into the unit. It outlives a token that is gone (a unit that died of it). */
  function fly(token, id, hit, i, look) {
    const { canvas } = env;
    const ticker = canvas.app?.ticker;
    if (!ticker || !canvas.interface) return;
    const calm = still();
    const part = numberOf(hit, look);
    part.box.visible = false;
    canvas.interface.addChild(part.box);
    let last = { x: token.center.x, y: token.center.y, from: null };
    let t = -i * HIT_GAP;
    const [landX, landY] = landAt(i);
    let knocked = null;
    const strikes = hit.res === "hp" && hit.n < 0 && !calm;
    const settle = () => { if (knocked && !token.destroyed && !token.mesh?.destroyed) token.renderFlags.set({ refreshPosition: true }); knocked = null; };
    const tick = () => {
      t += Math.min(ticker.elapsedMS, 100);
      if (part.box.destroyed || t >= HIT_END) { ticker.remove(tick); settle(); if (!part.box.destroyed) part.box.destroy({ children: true }); return; }
      if (!token.destroyed) last = { x: token.center.x, y: token.center.y, from: t < HIT_MS || !last.from ? tokens.at(token, id) : last.from };
      if (t < 0) return;
      const z = canvas.stage.scale.x || 1;
      const f = hitFrame(t, calm);
      const from = last.from ?? last;
      part.box.visible = !token.destroyed ? token.visible : true;
      part.box.position.set(from.x + (last.x + landX / z - from.x) * f.way, from.y + (last.y + landY / z - from.y) * f.way - f.lift / z);
      part.box.scale.set(1 / z);
      part.face.scale.set(f.scale);
      part.face.alpha = f.alpha;
      drawBurst(part.burst, f.burst, part.color);
      const push = strikes && !token.destroyed && token.mesh && !token.mesh.destroyed ? recoil(t - HIT_MS, token.w) : 0;
      if (push) {
        if (!knocked) knocked = { x: token.mesh.position.x, y: token.mesh.position.y };
        token.mesh.position.set(knocked.x + push, knocked.y);
      } else if (t > HIT_MS + 240) settle();
    };
    // Right before the frame is drawn, after the camera has moved: at the size and place of this very frame.
    ticker.add(tick, undefined, PIXI.UPDATE_PRIORITY.LOW + 0.5);
  }

  function draw({ scene, units }) {
    if (!env.canvas?.ready || env.canvas.scene?.id !== scene) return;
    const user = env.game.user;
    for (const u of units ?? []) {
      const token = env.canvas.tokens?.get(u.token);
      const actor = token?.actor;
      if (!actor || !token.visible) continue;
      const readable = user.isGM || enemyNumbers() || actor.testUserPermission(user, "OBSERVER") === true;
      let i = 0;
      let hp = 0;
      for (const e of u.effects ?? []) {
        const instance = readInstance(actor.effects.get(e.id)?.flags?.[MODULE_ID]?.effect);
        const face = instance ? faceOnToken(instance, user.isGM === true) : null;
        if (!face) continue;
        const wait = i * HIT_GAP;
        env.setTimeout(() => { if (!token.destroyed) tokens.step(token, e.id, e.turns); }, wait);
        for (const hit of e.hits ?? []) {
          if (hit.res === "hp") hp += 1;
          if (i >= HIT_MOST) continue;
          fly(token, e.id, hit, i, { readable, img: tokens.at(token, e.id).icon ? "" : face.img });
          i += 1;
        }
      }
      if (hp) hush(token.id, hp, flightTime(i) + 3000);
      until = Math.max(until, Date.now() + flightTime(i));
    }
  }

  /** GM: shows it everywhere and waits for the last strike. list: [{ token (document), effects: [{ id, turns, hits }] }] */
  async function play(list) {
    const scenes = new Map();
    let most = 0;
    for (const { token, effects } of list) {
      const id = token?.parent?.id;
      if (!id) continue;
      scenes.set(id, [...(scenes.get(id) ?? []), { token: token.id, effects }]);
      most = Math.max(most, effects.reduce((n, e) => n + e.hits.length, 0));
    }
    if (!most) return;
    for (const [scene, units] of scenes) {
      const msg = { kind: KIND, scene, units };
      env.game.socket.emit(channel, msg);
      draw(msg);
    }
    await new Promise((done) => env.setTimeout(done, flightTime(most)));
  }

  env.game.socket.on(channel, (msg, senderId) => { if (msg?.kind === KIND && env.game.users.get(senderId)?.isGM) draw(msg); });
  return { play, /** When the last strike on this client is over (ms). */ until: () => until };
}
