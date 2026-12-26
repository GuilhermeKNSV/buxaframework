import { MODULE_ID } from "../../data/module.mjs";
import { readPose, readPoses, poseAt, poseToken } from "../../core/summons/pose.mjs";
import { readSummon, readSummoned } from "../../core/summons/summon.mjs";
import { createStandBar } from "./stand-bar.mjs";

/**
 * Picture summons (owner 2026-12-23): the shared part of a summon a skill calls and one kept in the inventory — its
 * token data, where its summoner left it last time, and the bar to arrange it on the map.
 * How a summoner arranged a picture is kept on the summoner (flag `summonPoses`, by summon actor), so the next call
 * looks the same.
 * deps: { env, createMap (integrations/summon-pictures), onGone(tokenDoc) (its host left every map), dismiss(tokenDoc) }
 */
export function createPictures({ env, createMap = null, onGone, dismiss }) {
  const flagsOf = (doc) => doc?._source?.flags?.[MODULE_ID] ?? {};
  const setupOf = (actor) => readSummon(flagsOf(actor?.isToken ? actor.baseActor ?? actor : actor).summon);
  const summonerOf = (tokenDoc) => { const s = readSummoned(flagsOf(tokenDoc).summoned); try { return s ? env.foundry.utils.fromUuidSync(s.by) : null; } catch { return null; } };

  /** Kept on the token, and remembered on the summoner for the next call. */
  async function commit(tokenDoc, pose) {
    await tokenDoc.update({ [`flags.${MODULE_ID}.summoned.image`]: pose });
    const by = summonerOf(tokenDoc);
    if (by?.isOwner) await by.update({ [`flags.${MODULE_ID}.summonPoses.${tokenDoc.actorId}`]: pose }, { render: false });
  }

  async function ratioOf(src) {
    const tex = src ? await env.foundry.canvas.loadTexture(src).catch(() => null) : null;
    return tex?.width > 0 && tex.height > 0 ? tex.width / tex.height : 1;
  }

  /**
   * Turns a summon's token data into a picture on the host. base: the summon actor; point: dropped there (map pixels).
   * → its pose (also written into the data's place, size and drawing)
   */
  async function dress(data, { base, summoner, host, point = null }) {
    const setup = setupOf(base);
    const src = setup.picture || data.texture?.src || base.img;
    const box = { x: host.x, y: host.y, w: host.getSize().width, h: host.getSize().height, elevation: host.elevation, sort: host.sort };
    let pose = readPose(readPoses(flagsOf(summoner).summonPoses)[base.id] ?? setup.pose);
    pose = { ...pose, ratio: readPose({ ratio: await ratioOf(src) }).ratio };
    // Dropped on or around its summoner: it stands where it was dropped.
    if (point) { const at = poseAt(pose, point, box); if (Math.hypot(at.x, at.y) <= 3) pose = at; }
    Object.assign(data, poseToken(pose, box, host.parent.grid.size), { rotation: 0, lockRotation: true, locked: true });
    data.texture = { ...(data.texture ?? {}), src, scaleX: pose.flip ? -1 : 1, scaleY: 1, anchorX: 0.5, anchorY: 0.5, offsetX: 0, offsetY: 0, rotation: 0, fit: "contain" };
    data.ring = { ...(data.ring ?? {}), enabled: false };
    data.sight = { ...(data.sight ?? {}), enabled: false };
    data.randomImg = false;
    return pose;
  }

  const map = createMap?.({ env, commit, onGone }) ?? { start() {}, hostOf: () => null, poseOf: () => null, isPicture: () => false };
  const bar = createStandBar({ env, map, commit, dismiss });
  const start = () => { map.start(); bar.start(); };
  env.Hooks.once?.("setup", start);
  env.Hooks.once?.("ready", start);

  return { ...map, dress, setupOf, bar };
}
