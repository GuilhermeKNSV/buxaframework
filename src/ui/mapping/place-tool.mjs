import { planItem, planToken, sized, spun } from "../../core/mapping/things.mjs";

/**
 * The Place tool (plan decision 18): what is picked in the panel hangs on the pointer, a click puts it down, Shift + click keeps
 * it in hand. `[` `]` change its size, Q and E turn it. Tokens arrive hidden, storage arrives fixed to the map; the panel changes both.
 * deps: { env, board, scene(), level(), newId(), act(make), onChange() }
 */
export function createPlaceTool({ env, board, scene, level, newId, act, onChange }) {
  let armed = null, over = null, show = false, fix = true;
  const size = () => scene()._source.grid.size;
  const stamp = () => board.stamp(armed && over ? { ...armed, ...board.snap(over, armed) } : null);
  const change = (next) => { armed = next; stamp(); onChange(); };

  async function token({ uuid, scale, own, rot, turnedBy }, p) {
    const actor = await env.foundry.utils.fromUuid(uuid);
    if (!actor) return null;
    const floor = scene().levels.get(level())?.elevation.bottom, k = scale / own;
    const doc = await actor.getTokenDocument({ hidden: !p.show, level: level(), elevation: Number.isFinite(floor) ? floor : 0 }, { parent: scene() }), d = doc.toObject();
    const width = d.width * k, height = d.height * k, g = size();
    return planToken({ ...d, _id: newId(), width, height, x: Math.round(p.x - (width * g) / 2), y: Math.round(p.y - (height * g) / 2), ...(turnedBy ? { rotation: (rot + 360) % 360, lockRotation: false } : {}) });
  }

  return {
    get armed() { return armed; }, get show() { return show; }, get fix() { return fix; },
    setShow(v) { show = v; }, setFix(v) { fix = v; },
    /** pick: { type, uuid, name, img, w, h (squares), scale, rot, storage, free } or null. */
    arm(pick) { const g = size(), k = pick?.type === "item" ? 0.8 * (pick.scale / 100) : 1; change(pick && { ...pick, own: pick.scale, w: pick.w * g * k, h: pick.h * g * k }); },
    size(dir) { if (!armed) return false; change(sized(armed, dir)); return true; },
    turn(dir) { if (!armed) return false; change({ ...spun(armed, dir), turnedBy: true }); return true; },
    down: () => (armed ? { kind: "place" } : null),
    move(p) { over = p; stamp(); },
    up(p) {
      if (!armed) return;
      const a = armed, at = { ...board.snap(p, a), show }, here = level(), pinned = a.storage && fix;
      act(() => (a.type === "token" ? token(a, at) : planItem({ id: newId(), itemUuid: a.uuid, x: Math.round(at.x), y: Math.round(at.y), level: here, pinned, scale: a.scale, rot: a.rot })));
      if (!p.shift) change(null);
    },
    leave() { over = null; stamp(); },
    /** → true when something was in hand. */
    drop() { const had = Boolean(armed); if (had) change(null); return had; }
  };
}
