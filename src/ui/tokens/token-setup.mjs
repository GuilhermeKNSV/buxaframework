import { MODULE_ID } from "../../data/module.mjs";
import { readStamp, newStamp, groupFor, groupLook, readTokenGroups, kindOf, portraitOf, TOKEN_MODES, popTextureScale } from "../../core/tokens/stamp.mjs";
import { createTokenFiles } from "../../services/token-files.mjs";
import { createTokenStamperClass } from "./token-stamper.mjs";
import { exportStamp } from "./compose.mjs";
import { registerSettingsRun } from "../apps/settings-runs.mjs";

/**
 * Token stamper wiring (owner 2026-12-12). The actor's stamp lives in flag `tokenStamp`; a look's in its card.
 * Saving a stamp sets the token picture: the prototype token and this scene's linked tokens (a look: only when it is
 * the one worn). The sheet portrait shows the stamp's face (the token without its ring) instead of the full body.
 * Module setting `tokenImageMode`: body (the token is stamped from the full body), own (the token has its own
 * picture), single (one picture for full body, showcase and token).
 * deps: { env, gateway, authority, registry, BuxaAppMixin, looks (services/looks) }
 */
export function setupTokenStamps({ env, gateway, authority, registry, BuxaAppMixin, looks }) {
  const files = createTokenFiles({ env, authority });
  files.register();
  const Stamper = createTokenStamperClass(env.foundry.applications, BuxaAppMixin, { env, groups: () => registry.get("tokenGroups"), files });

  // Owner 2026-12-13: whenever a token's picture changes (stamper, looks, picture picker, by hand), a pop-out token is
  // drawn bigger on the map (its file has room around the ring) and a plain one goes back to its own size.
  const u = env.foundry?.utils;
  const fitPop = (changes, at, doc) => {
    const to = u?.getProperty(changes, `${at}.src`);
    if (typeof to !== "string") return;
    const cur = u.getProperty(doc, at) ?? {};
    const fix = popTextureScale(cur.src, to, u.getProperty(changes, `${at}.scaleX`) ?? cur.scaleX, u.getProperty(changes, `${at}.scaleY`) ?? cur.scaleY);
    if (fix) { u.setProperty(changes, `${at}.scaleX`, fix.scaleX); u.setProperty(changes, `${at}.scaleY`, fix.scaleY); }
  };
  env.Hooks?.on?.("preUpdateToken", (doc, changes) => fitPop(changes, "texture", doc));
  env.Hooks?.on?.("preUpdateActor", (actor, changes) => fitPop(changes, "prototypeToken.texture", actor));

  const mode = () => (TOKEN_MODES.includes(registry.get("tokenImageMode")) ? registry.get("tokenImageMode") : "body");
  const flags = (actor) => actor?._source?.flags?.[MODULE_ID] ?? {};
  const kind = (actor) => kindOf(actor?.type, flags(actor).npc?.kind);
  const stampOf = (actor) => readStamp(flags(actor).tokenStamp);
  const tokenSrc = (actor) => (actor.isToken ? actor.token?.texture?.src : actor.prototypeToken?.texture?.src) ?? actor.img;
  const group = (actor, s) => groupFor(registry.get("tokenGroups"), { kind: kind(actor), id: s?.group ?? null });

  /**
   * The actor's tokens already placed, on every scene, that should follow its token picture (owner 2026-12-13: "the ones
   * already on the scene didnt change"): linked ones, and unlinked ones still showing one of its old pictures (its
   * prototype's, its full body, or a token Buxa made for it). An unlinked token given a picture of its own keeps it.
   */
  function placedTokens(actor, olds) {
    const old = new Set(olds.filter(Boolean));
    const mine = `${String(actor.id).replace(/[^A-Za-z0-9]/g, "")}-`;
    const madeHere = (src) => typeof src === "string" && src.startsWith(`${files.dir()}/`) && src.slice(files.dir().length + 1).startsWith(mine);
    const out = [];
    for (const sc of env.game.scenes ?? []) {
      for (const t of sc.tokens ?? []) {
        if (t.actorId !== actor.id) continue;
        const src = t.texture?.src;
        if (t.actorLink || old.has(src) || madeHere(src)) out.push(t);
      }
    }
    return out;
  }

  /** Put a token picture on the actor's prototype token and on its tokens already placed (or on its own token). */
  async function setTokenPicture(actor, src) {
    if (actor.isToken) return gateway.update(actor.token, { texture: { src } }, { context: { action: "token-stamp" } });
    const olds = [actor.prototypeToken?.texture?.src, actor.img];
    await gateway.update(actor, { prototypeToken: { texture: { src } } }, { context: { action: "token-stamp" } });
    for (const t of placedTokens(actor, olds)) if (t.texture?.src !== src) await gateway.update(t, { texture: { src } }, { context: { action: "token-stamp" } });
  }

  /**
   * The stamp a new or reopened stamper starts from. src: the picture to stamp (Character images may pass one not
   * saved yet); else the full body, or in "own" mode the token's own picture.
   */
  function startStamp(actor, { look = null, src = null } = {}) {
    const old = look ? look.stamp : stampOf(actor);
    // The token already made (with its ring) is never stamped again: its own picture is.
    if (src && old && src === old.token) src = old.src;
    const pic = src || (look ? look.art || actor.img : (mode() === "own" ? old?.src || tokenSrc(actor) : actor.img));
    if (old) return { ...old, src: pic };
    return newStamp(pic, group(actor, null));
  }

  /** Open the stamper for the actor, or one of its looks (lookId). onDone(stamp) runs after saving. */
  function open(actor, { lookId = null, src = null, onDone = null } = {}) {
    if (!actor?.isOwner) return null;
    const look = lookId ? looks.read(actor).cards.find((c) => c.id === lookId) ?? null : null;
    const app = new Stamper({
      actor, key: look?.id ?? "", kind: kind(actor), title: look ? `${actor.name} · ${look.name}` : actor.name,
      stamp: startStamp(actor, { look, src }),
      onSave: async (s) => {
        if (look) {
          await looks.act(actor, { type: "stamp", id: look.id, value: s });
          if (looks.read(actor).worn === look.id) await setTokenPicture(actor, s.token);
        } else {
          await saveActorStamp(actor, s);
        }
        await onDone?.(s);
      }
    });
    app.render(true);
    return app;
  }

  /** The actor's stamp saved (flag) and its token put on the map. */
  async function saveActorStamp(actor, s) {
    await gateway.updateFlag(actor, "tokenStamp", () => s, { context: { action: "token-stamp" } });
    if (!looks.read(actor).worn) await setTokenPicture(actor, s.token);
  }

  /**
   * The full body changed (token made from it): make the token again from the new picture, placed and styled as
   * before. A picture that cannot be read or saved leaves the old token.
   */
  async function restamp(actor) {
    const s = startStamp(actor);
    const old = stampOf(actor);
    if (!s.src || (old?.token && old.src === s.src)) return;
    try {
      const paths = await files.save(actor, await exportStamp(env.document, s, group(actor, s)));
      if (paths) await saveActorStamp(actor, { ...s, group: s.group ?? group(actor, s).id, ...paths });
    } catch { /* the old token stays */ }
  }

  /** The sheet's round portrait: the face of the stamp in use (the worn look's, or the actor's), else the full body. */
  function portrait(actor) {
    const l = looks.read(actor);
    const worn = l.worn ? l.cards.find((c) => c.id === l.worn) : null;
    return portraitOf({ img: actor.img, stamp: worn ? worn.stamp : stampOf(actor), mode: mode() });
  }

  /**
   * Owner 2026-12-13 ("fix past tokens"): every actor in the world with no Buxa token yet gets one made from its full
   * body, with its group's ring, like a new actor. Tokens already placed on any scene that still show the old token
   * picture get the new one. Old files are kept. → { done, failed, skipped }
   */
  async function remakePast() {
    const isDefault = (img) => !img || /mystery-man|icons\/svg\//.test(img);
    const actors = [...(env.game.actors ?? [])];
    const todo = actors.filter((a) => !stampOf(a) && !isDefault(a.img));
    let done = 0, failed = 0;
    for (const actor of todo) {
      const old = actor.prototypeToken?.texture?.src ?? "";
      try {
        const g = group(actor, null);
        const s = newStamp(actor.img, g);
        const paths = await files.save(actor, await exportStamp(env.document, s, g));
        if (!paths) { failed++; continue; }
        await saveActorStamp(actor, { ...s, group: s.group ?? g.id, ...paths });
        for (const t of placedTokens(actor, [old, actor.img])) if (t.texture?.src !== paths.token) await gateway.update(t, { texture: { src: paths.token } }, { context: { action: "token-stamp" } });
        done++;
      } catch { failed++; }
    }
    return { done, failed, skipped: actors.length - todo.length };
  }
  registerSettingsRun("fixPastTokens", async () => {
    const r = await remakePast();
    return { text: env.game.i18n.format("BUXA.Set.Action.fixPastTokens.Done", r) };
  });

  const wornLook = (actor) => { const l = looks.read(actor); return l.worn ? l.cards.find((c) => c.id === l.worn) ?? null : null; };
  /** The token groups the GM made (module settings), and the one whose ring the actor's token wears now. */
  const groups = () => readTokenGroups(registry.get("tokenGroups")).groups;
  const groupOf = (actor) => group(actor, wornLook(actor)?.stamp ?? stampOf(actor));

  /**
   * Owner 2026-12-13 (token card → GM → Token border): the token made again with another group's ring, background and
   * colour; the picture stays placed as it was. With a look worn, that look's token. → true when it was saved.
   */
  async function setGroup(actor, id) {
    const g = groupFor(registry.get("tokenGroups"), { kind: kind(actor), id });
    if (!actor?.isOwner || g.id !== id) return false;
    const look = wornLook(actor);
    const s = { ...startStamp(actor, { look }), ...groupLook(g), group: g.id };
    if (!s.src) return false;
    const paths = await files.save(actor, await exportStamp(env.document, s, g));
    if (!paths) return false;
    if (!look) { await saveActorStamp(actor, { ...s, ...paths }); return true; }
    await looks.act(actor, { type: "stamp", id: look.id, value: { ...s, ...paths } });
    await setTokenPicture(actor, paths.token);
    return true;
  }

  return { open, portrait, restamp, mode, stampOf, tokenSrc, remakePast, groups, groupOf, setGroup };
}
