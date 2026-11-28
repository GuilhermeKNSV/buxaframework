/**
 * Extra handlers for things dropped on the map, asked before an Item becomes ground loot (ADR 0017: a DNA dropped on
 * a token is injected, never placed on the ground). A guard returns true when it handled the drop.
 */
const guards = [];
export function addCanvasDropGuard(fn) { if (typeof fn === "function") guards.push(fn); }
export function runCanvasDropGuards(data) { return guards.some((g) => { try { return g(data) === true; } catch { return false; } }); }
