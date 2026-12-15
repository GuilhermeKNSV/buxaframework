import { isPlainObject } from "./deep.mjs";

/**
 * Form helpers for drafts edited in place (pure). Paths use dots and list indexes: "dice.0.count".
 * Values are coerced by declared type; invalid numbers are kept as-is (NaN-free strings) so the
 * validator can name the field instead of silently "fixing" input.
 */
export function getPath(obj, path) {
  return path.split(".").reduce((o, k) => (o == null ? undefined : o[k]), obj);
}

/** Returns a new object with `value` set at `path`; containers on the way are copied, not mutated. */
export function setPath(obj, path, value) {
  const [head, ...rest] = path.split(".");
  const container = Array.isArray(obj) ? [...obj] : isPlainObject(obj) ? { ...obj } : /^\d+$/.test(head) ? [] : {};
  container[head] = rest.length ? setPath(container[head], rest.join("."), value) : value;
  return container;
}

/** Removes the key at `path` (used for "back to default" options). */
export function unsetPath(obj, path) {
  const parts = path.split(".");
  const last = parts.pop();
  const parent = parts.length ? getPath(obj, parts.join(".")) : obj;
  if (!isPlainObject(parent) || !(last in parent)) return obj;
  const { [last]: _gone, ...restParent } = parent;
  return parts.length ? setPath(obj, parts.join("."), restParent) : restParent;
}

/**
 * Coerces raw input text by type: "int" → integer, "number" → finite number, "bool" → boolean,
 * "text" → string. Unparseable numbers return the raw string, which validation then rejects by field.
 */
export function coerce(raw, type) {
  switch (type) {
    case "bool":
      return raw === true || raw === "true" || raw === "on";
    case "int": {
      const n = Number(String(raw).trim());
      return String(raw).trim() !== "" && Number.isInteger(n) ? n : String(raw);
    }
    case "number": {
      const n = Number(String(raw).trim());
      return String(raw).trim() !== "" && Number.isFinite(n) ? n : String(raw);
    }
    // An optional count: empty means 0 (off).
    case "int0": {
      if (String(raw).trim() === "") return 0;
      const n = Number(String(raw).trim());
      return Number.isInteger(n) ? n : String(raw);
    }
    case "num0": {
      if (String(raw).trim() === "") return 0;
      const n = Number(String(raw).trim());
      return Number.isFinite(n) ? n : String(raw);
    }
    // "Poison, Magic" → ["Poison", "Magic"]
    case "tags":
      return String(raw ?? "").split(",").map((t) => t.trim()).filter(Boolean);
    case "nullableInt": {
      if (String(raw).trim() === "") return null;
      const n = Number(String(raw).trim());
      return Number.isInteger(n) ? n : String(raw);
    }
    // Board 109 A: a dice row's "Also add" box (a Buxa proficiency, or none).
    case "proficiencyRef":
      return String(raw ?? "") ? { kind: "proficiency", key: String(raw) } : { kind: "none" };
    default:
      return String(raw);
  }
}

/** Validator field "dice[0].count" → form path "dice.0.count". */
export const errorFieldToPath = (field) => field.replace(/\[(\d+)\]/g, ".$1");

/** Splits validator errors ("field: message") into a map path → message. */
export function errorsByPath(errors) {
  const out = {};
  for (const e of errors) {
    const i = e.indexOf(": ");
    const field = i === -1 ? e : e.slice(0, i);
    out[errorFieldToPath(field)] = i === -1 ? e : e.slice(i + 2);
  }
  return out;
}
