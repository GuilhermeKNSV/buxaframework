/**
 * Where a pickup notice rises: the top centre of the token that got the item (the given one, else a controlled
 * one, else any on this scene), in screen coordinates. A hidden token gives no point for players, so the notice
 * never reveals where it stands; they get the normal notice position instead.
 */
export function tokenPointFor(env) {
  return (actor, token) => {
    const canvas = env.canvas;
    if (!canvas?.ready) return null;
    const isGM = env.game?.user?.isGM === true;
    const seen = (x) => isGM || !x?.document?.hidden;
    const of = (x) => x.actor === actor || x.actor?.id === actor.id;
    const t = token ?? (actor && (canvas.tokens.controlled.find((x) => x.actor === actor && seen(x)) ?? canvas.tokens.placeables.find((x) => of(x) && seen(x))));
    if (!t || t.destroyed || !seen(t)) return null;
    return canvas.clientCoordinatesFromCanvas({ x: t.center.x, y: t.document.y });
  };
}
