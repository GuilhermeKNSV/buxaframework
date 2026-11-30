import { normalizeVision, visionKindOf, sightPatch, visionValue, VISION_KINDS } from "../../core/scene/vision.mjs";

/**
 * Default vision (owner 2026-11-30).
 * - A new actor gets its kind's default range and angle on its prototype token (world setting visionDefaults).
 * - setAll: the GM drawer's Set vision writes a range and/or angle onto every actor of a kind (or all kinds) and onto
 *   their tokens on the current scene, overwriting what they had.
 * deps: { env, registry, moduleId }
 */
export function installVisionDefaults({ env, registry, moduleId }) {
  const kindOf = (a) => visionKindOf(a.type, a._source?.flags?.[moduleId]?.npc?.kind);

  // Runs after Buxa's own preCreateActor (which gives a new NPC its kind flag).
  env.Hooks.on("preCreateActor", (actor, _data, _options, userId) => {
    if (userId !== env.game.user.id) return;
    const patch = sightPatch(normalizeVision(registry.get("visionDefaults")).value.kinds[kindOf(actor)]);
    if (patch) actor.updateSource({ prototypeToken: { sight: patch } });
  });

  /** kind: one of VISION_KINDS or "all"; range / angle: raw form text, blank keeps what each has. → { actors, tokens } | null */
  async function setAll(kind, range, angle) {
    const patch = sightPatch({ range: visionValue("range", range), angle: visionValue("angle", angle) });
    if (!patch || !(kind === "all" || VISION_KINDS.includes(kind))) return null;
    const hit = (a) => a && (kind === "all" ? kindOf(a) !== null : kindOf(a) === kind);
    const actors = env.game.actors.filter(hit);
    const sight = Object.fromEntries(Object.entries(patch).map(([k, v]) => [`prototypeToken.sight.${k}`, v]));
    if (actors.length) await env.Actor.implementation.updateDocuments(actors.map((a) => ({ _id: a.id, ...sight })));
    const scene = env.canvas?.scene;
    const tokens = scene ? scene.tokens.filter((t) => hit(t.actor)) : [];
    const tsight = Object.fromEntries(Object.entries(patch).map(([k, v]) => [`sight.${k}`, v]));
    if (tokens.length) await scene.updateEmbeddedDocuments("Token", tokens.map((t) => ({ _id: t.id, ...tsight })));
    return { actors: actors.length, tokens: tokens.length };
  }

  return { setAll };
}
