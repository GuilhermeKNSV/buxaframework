/**
 * Bags and their compartments (M6; spec equipment-storage R12–R24, R40, R44, R46, R48; design m5/BagsInventory A,
 * m5/ConfigStorage). Pure.
 *
 * Item rules:   storage = { compartments: [{ id, label, cols, rows, mask: [[x, y]], mode, look }] }
 *               mode: "follow" (the holder's inventory mode) | "simple" (one cell per item) | "complex" (real shape)
 *               look: { style: "item" | "neutral" | "custom", color, border, background }
 * Placements:   the actor's inventory flag gains `bags { itemId: { bag, comp, x, y, rot } }` (ADR 0016: one flag, one
 *               revision, so moving between the grid, a slot and a compartment is one write). A bagged item is
 *               neither on the grid nor in a slot. Contents are real actor items (R16).
 */
import { isPlainObject } from "../deep.mjs";
import { ROTATIONS, normalizeShape, footprint, isConnected, cellKey } from "../inventory/geometry.mjs";
import { planMove, findSpot } from "../inventory/plans.mjs";
import { validateOpening } from "./opening.mjs";

export const STORAGE_LIMITS = Object.freeze({ compartments: 12, cells: 144, side: 12, label: 48 });
export const STORAGE_MODES = Object.freeze(["follow", "simple", "complex"]);
export const LOOK_STYLES = Object.freeze(["item", "neutral", "custom"]);
const ID = /^[A-Za-z0-9_-]{1,32}$/;

/** A new compartment: a full rectangle. */
export function defaultCompartment(id, label = "", cols = 4, rows = 2) {
  const mask = [];
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) mask.push([x, y]);
  return { id, label, cols, rows, mask, mode: "follow", look: { style: "item", color: "", border: true, background: true } };
}

/** Validation (items R3 style: the field is named, nothing is silently fixed). */
export function validateStorage(storage, err, f = "storage") {
  if (storage === undefined || storage === null) return;
  if (!isPlainObject(storage) || !Array.isArray(storage.compartments)) return err(f, "a list of compartments");
  if (storage.compartments.length > STORAGE_LIMITS.compartments) err(`${f}.compartments`, `up to ${STORAGE_LIMITS.compartments}`);
  validateOpening(storage.opening, err, `${f}.opening`);
  const ids = new Set();
  storage.compartments.forEach((c, i) => {
    const cf = `${f}.compartments.${i}`;
    if (!isPlainObject(c)) return err(cf, "a compartment");
    if (typeof c.id !== "string" || !ID.test(c.id) || ids.has(c.id)) err(`${cf}.id`, "a unique id");
    ids.add(c.id);
    if (typeof c.label !== "string" || c.label.length > STORAGE_LIMITS.label) err(`${cf}.label`, `text up to ${STORAGE_LIMITS.label} characters`);
    const side = (v) => Number.isInteger(v) && v >= 1 && v <= STORAGE_LIMITS.side;
    if (!side(c.cols) || !side(c.rows)) err(`${cf}.size`, `1 to ${STORAGE_LIMITS.side} by 1 to ${STORAGE_LIMITS.side}`);
    if (!STORAGE_MODES.includes(c.mode)) err(`${cf}.mode`, "like the inventory, simple or complex");
    if (!Array.isArray(c.mask) || !c.mask.length) err(`${cf}.mask`, "at least one cell (R14: an empty shape is not allowed)");
    else {
      const inside = c.mask.every((m) => Array.isArray(m) && Number.isInteger(m[0]) && Number.isInteger(m[1]) && m[0] >= 0 && m[1] >= 0 && m[0] < c.cols && m[1] < c.rows);
      const unique = new Set(c.mask.map((m) => `${m[0]},${m[1]}`)).size === c.mask.length;
      if (!inside || !unique) err(`${cf}.mask`, "cells inside the compartment, each once");
      else if (c.mask.length > STORAGE_LIMITS.cells) err(`${cf}.mask`, `up to ${STORAGE_LIMITS.cells} cells`);
      else if (!isConnected(c.mask)) err(`${cf}.mask`, "one piece (every cell touches another)");
    }
    const look = c.look;
    if (!isPlainObject(look) || !LOOK_STYLES.includes(look.style) || typeof look.border !== "boolean" || typeof look.background !== "boolean") err(`${cf}.look`, "a look");
  });
}

/** The compartments of an item's rules ([] when it is not a bag). */
export const compartmentsOf = (rules) => (Array.isArray(rules?.storage?.compartments) ? rules.storage.compartments : []);

/** The packing a compartment really uses. "follow" takes the holder's inventory mode (R13). */
export const modeOf = (comp, inventoryMode) => (comp.mode === "follow" ? (inventoryMode === "complex" ? "complex" : "simple") : comp.mode);

/** Read the `bags` placements; anything malformed is ignored (never misread, ADR 0001). */
export function readBags(raw) {
  const out = {};
  if (!isPlainObject(raw)) return out;
  for (const [id, p] of Object.entries(raw)) {
    if (!isPlainObject(p) || typeof p.bag !== "string" || typeof p.comp !== "string") continue;
    if (!Number.isInteger(p.x) || !Number.isInteger(p.y) || !ROTATIONS.includes(p.rot ?? 0)) continue;
    out[id] = { bag: p.bag, comp: p.comp, x: p.x, y: p.y, rot: p.rot ?? 0 };
  }
  return out;
}

/**
 * The board of one compartment, shaped like the inventory board so the inventory's own plans work on it (R13,
 * R22, R46): cells outside the mask are blocked; in Simple mode every item takes one cell (shape [[0, 0]]).
 * items: models of the items placed in this compartment (bags[id].comp === comp.id) · mode: resolved mode
 * → { mode, cols, rows, slots, blocked, occupancy, placed, overflow, capacity, used, comp }
 */
export function compartmentBoard(comp, mode, items, bags) {
  const complex = mode === "complex";
  const inMask = new Set(comp.mask.map(([x, y]) => cellKey(x, y)));
  const blocked = new Set();
  for (let y = 0; y < comp.rows; y++) for (let x = 0; x < comp.cols; x++) if (!inMask.has(cellKey(x, y))) blocked.add(cellKey(x, y));
  // Simple mode works by slot index; cells outside the shape count as taken so no item lands there.
  const occupancy = new Map(complex ? [] : [...blocked].map((k) => [k, "__hole__"]));
  const placed = [];
  const overflow = [];
  for (const item of [...items].sort((a, b) => String(a.id).localeCompare(String(b.id)))) {
    const p = bags[item.id];
    const shape = complex ? normalizeShape(item.shape) : [[0, 0]];
    const pos = { x: p.x, y: p.y, rot: complex ? p.rot : 0 };
    const cells = footprint(shape, pos);
    const outside = cells.some(([x, y]) => x < 0 || y < 0 || x >= comp.cols || y >= comp.rows || blocked.has(cellKey(x, y)));
    const clash = cells.some(([x, y]) => occupancy.has(cellKey(x, y)));
    // A shrunk or reshaped compartment never loses items: they wait in the recovery strip (R14).
    if (outside || clash) { overflow.push({ ...item, reason: outside ? "outside" : "overlap" }); continue; }
    for (const [x, y] of cells) occupancy.set(cellKey(x, y), item.id);
    placed.push({ ...item, shape, ...pos, slot: pos.y * comp.cols + pos.x, cells });
  }
  return {
    mode: complex ? "complex" : "simple", cols: comp.cols, rows: comp.rows, slots: comp.cols * comp.rows, blocked, occupancy, placed, overflow,
    capacity: inMask.size, used: complex ? [...occupancy.values()].filter((v) => v !== "__hole__").length : placed.length, comp,
    weight: { enabled: false, total: 0, capacity: 0, over: false }
  };
}

/** Grid-style placements of one compartment (what the inventory planners read and write). */
function asPlacements(board) {
  const cells = {};
  const slots = {};
  for (const p of board.placed) { cells[p.id] = { x: p.x, y: p.y, rot: p.rot }; slots[p.id] = p.slot; }
  return { cells, slots };
}

/**
 * Move an item into (or within) a compartment at a target (complex: { x, y, rot }; simple: { slot }), with the
 * inventory's own rules (Simple swaps with an occupant). → { ok, bags, swapped? } | { ok: false, reason }
 */
export function planIntoCompartment(board, bags, item, target, bagId) {
  const res = planMove(board, asPlacements(board), item, target);
  if (!res.ok) return res;
  const out = { ...bags };
  const write = (id) => {
    if (board.mode === "complex") { const c = res.placements.cells[id]; out[id] = { bag: bagId, comp: board.comp.id, x: c.x, y: c.y, rot: c.rot ?? 0 }; }
    else { const s = res.placements.slots[id]; out[id] = { bag: bagId, comp: board.comp.id, x: s % board.cols, y: Math.floor(s / board.cols), rot: 0 }; }
  };
  write(item.id);
  if (res.swapped) write(res.swapped);
  return { ok: true, bags: out, swapped: res.swapped ?? null };
}

/** Dropping on the bag itself (R24): the first compartment (in order) where the item fits; refused when none does. */
export function planFirstFit(boards, bags, item, bagId) {
  for (const board of boards) {
    const spot = findSpot(board, item, { rot: 0 });
    if (spot) return planIntoCompartment(board, bags, item, board.mode === "complex" ? spot : { slot: spot.slot }, bagId);
  }
  return { ok: false, reason: "bag-full" };
}

/** Every item inside a bag, at any depth (R17: a bag moves with everything in it). Bounded against broken data. */
export function contentsOf(bags, bagId) {
  const out = [];
  const seen = new Set([bagId]);
  const queue = [bagId];
  while (queue.length && out.length < 10000) {
    const b = queue.shift();
    for (const [id, p] of Object.entries(bags)) {
      if (p.bag === b && !seen.has(id)) { seen.add(id); out.push(id); queue.push(id); }
    }
  }
  return out;
}

/** May `itemId` go inside `bagId` (R19)? Never into itself or into anything inside it. */
export function canHold(bags, bagId, itemId) {
  if (bagId === itemId) return false;
  return !contentsOf(bags, itemId).includes(bagId);
}

/** Take items out of bags (they then go to the grid or a slot through the normal plans). */
export function withoutBags(bags, ids) {
  const out = { ...bags };
  for (const id of ids) delete out[id];
  return out;
}
