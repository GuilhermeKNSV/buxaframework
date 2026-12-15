import { AuthorityRejection } from "./authority.mjs";

/**
 * Where stamped tokens are saved (owner 2026-12-12): worlds/<world>/buxa-tokens, one new file name per save so the
 * map never shows an old cached picture. A player who may not upload files sends the two PNGs to the active GM,
 * who checks the player owns the actor and uploads them (ADR 0006).
 * deps: { env, authority }
 */
export const TOKEN_DIR = "buxa-tokens";
const MAX_BYTES = 4 * 1024 * 1024;
const OP = "tokens.upload";

export function createTokenFiles({ env, authority }) {
  const FP = () => env.foundry.applications.apps.FilePicker.implementation;
  const dir = () => `worlds/${env.game.world.id}/${TOKEN_DIR}`;
  let ready = false;

  async function ensureDir() {
    if (ready) return;
    try { await FP().browse("data", dir()); } catch { await FP().createDirectory("data", dir(), {}); }
    ready = true;
  }

  async function put(name, blob) {
    await ensureDir();
    const file = new env.File([blob], name, { type: "image/png" });
    const res = await FP().upload("data", dir(), file, {}, { notify: false });
    return typeof res?.path === "string" ? res.path : null;
  }

  const fileName = (actorId) => `${String(actorId).replace(/[^A-Za-z0-9]/g, "")}-${Date.now().toString(36)}`;

  const toB64 = async (blob) => {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let s = "";
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return env.btoa(s);
  };
  const fromB64 = (b64) => {
    if (typeof b64 !== "string" || b64.length > (MAX_BYTES * 4) / 3 + 8) throw new AuthorityRejection("too-big");
    const bin = env.atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
    // A PNG starts with its signature; anything else is refused.
    if (out[0] !== 0x89 || out[1] !== 0x50 || out[2] !== 0x4e || out[3] !== 0x47) throw new AuthorityRejection("not-png");
    return new env.Blob([out], { type: "image/png" });
  };

  /** Save a token and its face for an actor → { token, face } paths, or null. */
  async function save(actor, { token, face, pop = false }) {
    const name = fileName(actor.id);
    // A token with a pop-out is marked in its file name (core/tokens/stamp popScaleOf): the map draws it bigger.
    const tokenFile = `${name}${pop ? "-pop" : ""}.png`;
    if (env.game.user?.can?.("FILES_UPLOAD") !== false) {
      const t = await put(tokenFile, token);
      const fc = await put(`${name}-face.png`, face);
      return t && fc ? { token: t, face: fc } : null;
    }
    const res = await authority.request(OP, { actor: actor.uuid, token: await toB64(token), face: await toB64(face), pop: pop === true });
    return res.ok && typeof res.result?.token === "string" ? res.result : null;
  }

  /** GM side of a player's save. */
  function register() {
    authority.register(OP, async ({ payload, senderId }) => {
      const user = env.game.users.get(senderId);
      const actor = typeof payload?.actor === "string" ? env.foundry.utils.fromUuidSync(payload.actor) : null;
      if (!user || !actor || actor.documentName !== "Actor" || !actor.testUserPermission(user, "OWNER")) throw new AuthorityRejection("not-owner");
      const name = fileName(actor.id);
      const t = await put(`${name}${payload.pop === true ? "-pop" : ""}.png`, fromB64(payload.token));
      const fc = await put(`${name}-face.png`, fromB64(payload.face));
      if (!t || !fc) throw new AuthorityRejection("upload-failed");
      return { token: t, face: fc };
    });
  }

  return { save, register, dir };
}
