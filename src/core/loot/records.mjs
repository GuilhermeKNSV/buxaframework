/**
 * Scene loot records (spec scene-items R1-R2, R8, R10, R12-R13, R28, R33, R52-R56; ADR 0005). Pure.
 * Stored in the Scene flag `loot`: { schemaVersion, rev, items: { [id]: record } }.
 * Corrupt data fails closed (R8): transfers on that scene are blocked and the GM is told.
 */
import { isPlainObject, deepClone } from "../deep.mjs";
import { readVersioned } from "../versioned.mjs";
import { isRarity, cleanRarity } from "../rarity.mjs";
import { notWorn } from "../equipment/equip-mark.mjs";
import { normalizeShape, validateShape } from "../inventory/geometry.mjs";
import { sceneLookOf, stackArtFor } from "../items/looks.mjs";

export const LOOT_VERSION = 1;
export const LOOT_RULES_VERSION = 1;

export const defaultLootRules = () => ({
  schemaVersion: LOOT_RULES_VERSION,
  looting: true,
  lootDistance: 10,
  dropRange: { enabled: false, distance: 30, outline: true },
  // Beams (owner pick 2026-11-08, design m4/BeamOptions A): "pillar" or "off". Shown while right-click is
  // held; `beamFrom` "none" (owner default) or a rarity from which beams stay on all the time; height in grid squares. Names: "held" | "hover" | "always".
  look: "pillar",
  beamFrom: "none",
  beamHeight: 6,
  names: "held"
});

export const BEAM_LOOKS = Object.freeze(["pillar", "off"]);
export const NAME_MODES = Object.freeze(["held", "hover", "always"]);

export function normalizeLootRules(stored) {
  const d = defaultLootRules();
  const v = isPlainObject(stored) ? { ...d, ...deepClone(stored), dropRange: { ...d.dropRange, ...(stored.dropRange ?? {}) } } : d;
  const errors = [];
  const dist = (n) => Number.isFinite(n) && n >= 0 && n <= 10000;
  if (!dist(v.lootDistance)) errors.push("lootDistance: 0 to 10000");
  if (!dist(v.dropRange.distance)) errors.push("dropRange.distance: 0 to 10000");
  // Earlier builds stored "beam" / "shadow"; they mean the pillar and no beam.
  if (v.look === "beam") v.look = "pillar";
  if (v.look === "shadow") v.look = "off";
  if (!BEAM_LOOKS.includes(v.look)) errors.push("look: pillar or off");
  if (v.beamFrom !== "none" && !isRarity(v.beamFrom)) errors.push("beamFrom: none or a rarity");
  if (!(Number.isFinite(v.beamHeight) && v.beamHeight >= 1 && v.beamHeight <= 30)) errors.push("beamHeight: 1 to 30 squares");
  if (!NAME_MODES.includes(v.names)) errors.push("names: held, hover or always");
  v.schemaVersion = LOOT_RULES_VERSION;
  return { value: v, errors };
}

export const emptyLoot = () => ({ schemaVersion: LOOT_VERSION, rev: 0, items: {} });

const validRecord = (r) => isPlainObject(r) && typeof r.id === "string" && Number.isFinite(r.x) && Number.isFinite(r.y)
  && Number.isFinite(r.size) && r.size > 0 && Number.isSafeInteger(r.quantity) && r.quantity >= 0 && isPlainObject(r.data);

/** @returns {{ loot: object, problem: string | null }} problem "malformed" blocks transfers (fail closed). */
export function readLoot(stored) {
  const r = readVersioned(stored, [LOOT_VERSION]);
  if (!r.ok) return { loot: emptyLoot(), problem: r.reason === "missing" ? null : r.reason };
  const items = r.value.items;
  if (!isPlainObject(items) || !Object.entries(items).every(([id, rec]) => validRecord(rec) && rec.id === id)) {
    return { loot: emptyLoot(), problem: "malformed" };
  }
  return { loot: { ...emptyLoot(), ...deepClone(r.value) }, problem: null };
}

/** A record for an item put on the ground. `point` is where the artwork's centre goes (R12). */
export function makeRecord({ id, data, quantity, point, size, origin, at, level = null }) {
  const rules = data?.flags?.buxaframework?.item;
  const rarity = cleanRarity(rules?.rarity, "common");
  const snapshot = notWorn(deepClone(data), { quantity });
  delete snapshot._id;
  return {
    id, rev: 0, x: point.x - size / 2, y: point.y - size / 2, size, rot: 0,
    quantity, name: String(data.name ?? "Item"), img: String(data.img ?? ""), rarity, data: snapshot,
    origin: origin ?? null, at, ...(level ? { level } : {}) // its floor (core/loot/floor); none: every floor
  };
}

export const centerOf = (rec) => ({ x: rec.x + rec.size / 2, y: rec.y + rec.size / 2 });

/** Distance between two points in scene units (R10): missing coordinates count as infinitely far. */
export function distanceUnits(a, b, gridSize, gridDistance) {
  const ok = (p) => p && Number.isFinite(Number(p.x)) && Number.isFinite(Number(p.y));
  if (!ok(a) || !ok(b) || !(gridSize > 0)) return Infinity;
  return (Math.hypot(Number(a.x) - Number(b.x), Number(a.y) - Number(b.y)) / gridSize) * gridDistance;
}

/** Keep the whole artwork inside the scene's playable rectangle (R12). */
export function clampInside(point, size, rect) {
  const half = size / 2;
  return {
    x: Math.min(rect.x + rect.width - half, Math.max(rect.x + half, point.x)),
    y: Math.min(rect.y + rect.height - half, Math.max(rect.y + half, point.y))
  };
}

/** Quick drop spot next to a token (R28, R55): fixed candidate order around it, first one inside the scene. */
export function quickDropPoint(tokenCenter, gridSize, rect, taken = []) {
  const offsets = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1], [2, 0], [0, 2]];
  for (const [dx, dy] of offsets) {
    const p = { x: tokenCenter.x + dx * gridSize, y: tokenCenter.y + dy * gridSize };
    const inside = p.x > rect.x && p.y > rect.y && p.x < rect.x + rect.width && p.y < rect.y + rect.height;
    if (inside && !taken.some((t) => Math.hypot(t.x - p.x, t.y - p.y) < gridSize / 2)) return p;
  }
  return clampInside(tokenCenter, gridSize, rect);
}

const tileArt = (a) => {
  const n = (v, lo, hi) => Number.isFinite(v) && v >= lo && v <= hi;
  return a && n(a.scale, 20, 300) && n(a.rot, -180, 180) && n(a.x, -200, 200) && n(a.y, -200, 200) ? { scale: a.scale, rot: a.rot, x: a.x, y: a.y } : null;
};

/** What a player may see of a record (R21): the name, art, rarity, quantity and place only. */
export function publicView(rec) {
  // The shape is public: anyone carrying it to an inventory sees the cells it will take.
  const raw = rec.data?.flags?.buxaframework?.item?.shape;
  const shape = Array.isArray(raw) && !validateShape(raw).length ? normalizeShape(raw) : [[0, 0]];
  // How it looks on the map (items R79-R80) is public too: its map image, size, turn, beam and name placement, stack art.
  const rules = rec.data?.flags?.buxaframework?.item;
  return { id: rec.id, x: rec.x, y: rec.y, size: rec.size, rot: rec.rot, quantity: rec.quantity, name: rec.name, img: rec.img, rarity: rec.rarity, shape,
    look: sceneLookOf(rules), stack: stackArtFor(rules, rec.quantity),
    // Its inventory art (size, turn, offset) and plain-icon choice, so the tile carried over a sheet looks like the real tile.
    art: tileArt(rules?.art), plain: typeof rules?.display?.plainIcon === "boolean" ? rules.display.plainIcon : null,
    // A bag on the ground (M6, board 26/27): players may open it; locked shows a small lock.
    // Hidden by the GM (board 35): no shadow and no beam, so it looks like part of the scene.
    quiet: rec.quiet === true,
    // Owner 2026-11-29 (GM drawer): invisible to players (grey for the GM) and locked against players' drags.
    invisible: rec.invisible === true, locked: rec.locked === true,
    // Buxa Mapping: its floor, and storage fixed to the map.
    level: rec.level ?? null, pinned: rec.pinned === true,
    bag: Array.isArray(rules?.storage?.compartments) && rules.storage.compartments.length ? { locked: Boolean(rules.storage.opening?.key) && rec.data?.flags?.buxaframework?.unlocked !== true } : null };
}
