import { deepEqual, isPlainObject, deepClone } from "./deep.mjs";

/** Marker for "remove this key". Services translate it to Foundry's `_del` operator. */
export const DELETE = Symbol("buxa.delete");

/** An own data key even for "__proto__" (plain assignment would swap the object's prototype instead). */
const put = (obj, key, value) => Object.defineProperty(obj, key, { value, writable: true, enumerable: true, configurable: true });

/**
 * Minimal change set turning `current` into `next`, for a recursive (merging) update.
 * Plain objects are diffed key by key; arrays and primitives are replaced whole.
 * Keys present in `current` but absent in `next` become DELETE.
 * @returns {object|null} null when nothing changed.
 */
export function diffObject(current, next) {
  const base = isPlainObject(current) ? current : {};
  const out = {};
  for (const [key, value] of Object.entries(next)) {
    const before = Object.hasOwn(base, key) ? base[key] : undefined;
    if (value === undefined) {
      if (Object.hasOwn(base, key)) put(out, key, DELETE);
    } else if (isPlainObject(value) && isPlainObject(before)) {
      const inner = diffObject(before, value);
      if (inner) put(out, key, inner);
    } else if (!deepEqual(before, value)) {
      put(out, key, deepClone(value));
    }
  }
  for (const key of Object.keys(base)) {
    if (!Object.hasOwn(next, key)) put(out, key, DELETE);
  }
  return Object.keys(out).length ? out : null;
}

/** Applies a change set (the inverse of diffObject). Pure: returns a new object. */
export function applyDiff(current, changes) {
  const out = isPlainObject(current) ? { ...current } : {};
  for (const [key, value] of Object.entries(changes)) {
    if (value === DELETE) delete out[key];
    else if (isPlainObject(value) && isPlainObject(out[key])) put(out, key, applyDiff(out[key], value));
    else put(out, key, deepClone(value));
  }
  return out;
}

/** Replaces every DELETE marker using `toOperator` (e.g. () => foundry `_del`). */
export function mapDeletes(changes, toOperator) {
  const out = {};
  for (const [key, value] of Object.entries(changes)) {
    if (value === DELETE) put(out, key, toOperator());
    else if (isPlainObject(value)) put(out, key, mapDeletes(value, toOperator));
    else put(out, key, value);
  }
  return out;
}
