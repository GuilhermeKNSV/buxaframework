/**
 * What the maps index shows (ui/scene/map-index). Pure.
 * levels: Foundry's own list for the viewed scene, highest first ([{ id, sceneId, name, users }]) or null · maps: the scene's
 * Buxa maps (core/mapping/build readMaps) · here: the viewed level's id.
 * Floors come out from the ground up, left to right.
 * → [{ id, name, on, ground, sceneId, users, levels }]: one group without a name for an ordinary scene; for an atlas one per map,
 *   and only the map on screen shows its floors.
 */
export function floorGroups(levels, maps, here) {
  const list = (levels ?? []).map((l) => ({ ...l, on: l.id === here })).reverse();
  if (!list.length) return [];
  const own = maps.map((m) => ({ m, levels: list.filter((l) => m.levels.includes(l.id)) })).filter((g) => g.levels.length);
  if (own.length < 2) return [{ id: "", name: "", on: true, levels: list }];
  const taken = new Set(own.flatMap((g) => g.levels.map((l) => l.id)));
  const groups = own.map(({ m, levels: mine }) => {
    const on = mine.some((l) => l.on);
    return { id: m.id, name: m.name, on, sceneId: mine[0].sceneId, ground: mine.some((l) => l.id === m.ground) ? m.ground : mine[0].id, users: mine.flatMap((l) => l.users ?? []), levels: on && mine.length > 1 ? mine : null };
  });
  // A level nobody put in a map is still reachable.
  const loose = list.filter((l) => !taken.has(l.id));
  return loose.length ? [...groups, { id: "", name: "", on: false, levels: loose }] : groups;
}

const plain = (s) => String(s ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
export const findText = (...parts) => plain(parts.filter(Boolean).join(" "));
/** Every word typed has to be somewhere in the name or folder. */
export const matches = (text, query) => plain(query).split(/\s+/).filter(Boolean).every((w) => text.includes(w));
