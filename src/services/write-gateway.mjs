import { deepClone, deepEqual, deepFreeze, isPlainObject } from "../core/deep.mjs";
import { diffObject, mapDeletes } from "../core/diff.mjs";

/** A stored rev as a whole number: an integer string counts as its number; anything else damaged counts as 0. */
const revNumber = (raw) => {
  const n = typeof raw === "string" && raw.trim() !== "" ? Number(raw) : raw;
  return Number.isInteger(n) && n >= 0 ? n : 0;
};

/**
 * The only path for document writes (ADR 0006).
 * - Serialized per document: operations on one document run one after another, each reading fresh data.
 * - No-op writes are skipped (no socket traffic, no renders, no hooks).
 * - Flag objects carry `rev`; a caller may require the rev it planned against (stale → re-plan or fail).
 * - Deletions use the V14 `_del` operator (`deleteOperator`), never the deprecated "-=key".
 * - Failures are reported to the user once and returned, never thrown into UI code.
 *
 * @param {{ moduleId: string, deleteOperator: () => unknown, logger: object }} deps
 */
export function createWriteGateway({ moduleId, deleteOperator, logger }) {
  const queues = new Map();

  function enqueue(doc, task) {
    const key = doc.uuid;
    const tail = queues.get(key) ?? Promise.resolve();
    const run = tail.then(task, task);
    const settled = run.catch(() => {});
    queues.set(key, settled);
    settled.then(() => {
      if (queues.get(key) === settled) queues.delete(key);
    });
    return run;
  }

  const readFlag = (doc, key) => doc._source?.flags?.[moduleId]?.[key];

  async function write(doc, data, context, extra = {}) {
    try {
      const result = await doc.update(data, { ...extra, buxa: { via: "gateway", ...context } });
      // Foundry resolves undefined when a preUpdate hook cancelled the update: nothing was saved.
      if (result === undefined) return { ok: true, changed: false, cancelled: true };
      return { ok: true, changed: true };
    } catch (error) {
      logger.userError(`Could not save changes to "${doc.name ?? doc.uuid}".`, error);
      return { ok: false, reason: "error", error };
    }
  }

  /**
   * Read-modify-write of one module flag object.
   * @param {object} doc Foundry document
   * @param {string} key flag key under the module scope
   * @param {(current: object|undefined) => object|undefined} produce returns the next value (never mutate the input)
   * @param {{ expectedRev?: number, context?: object }} [options]
   */
  function updateFlag(doc, key, produce, { expectedRev, context } = {}) {
    return enqueue(doc, async () => {
      const current = readFlag(doc, key);
      if (expectedRev !== undefined && revNumber(current?.rev) !== revNumber(expectedRev)) {
        return { ok: false, reason: "stale", current };
      }
      let next;
      try {
        next = produce(deepFreeze(deepClone(current)));
      } catch (error) {
        logger.error(`flag "${key}" producer failed`, error);
        return { ok: false, reason: "error", error };
      }
      if (next === undefined) {
        if (current === undefined) return { ok: true, changed: false, value: undefined };
        const res = await write(doc, { flags: { [moduleId]: { [key]: deleteOperator() } } }, context);
        return { ...res, value: res.changed ? undefined : current };
      }
      if (!isPlainObject(next)) {
        logger.error(`flag "${key}" producer returned a non-object`, next);
        return { ok: false, reason: "invalid" };
      }
      const { rev: _ignored, ...body } = next;
      const { rev: currentRev, ...currentBody } = current ?? {};
      if (current !== undefined && deepEqual(body, currentBody)) return { ok: true, changed: false, value: current };
      const value = { ...body, rev: revNumber(currentRev) + 1 };
      const changes = current === undefined ? value : mapDeletes(diffObject(current, value), deleteOperator);
      const res = await write(doc, { flags: { [moduleId]: { [key]: changes } } }, context);
      return { ...res, value: res.ok && res.changed ? value : current };
    });
  }

  /**
   * Update ordinary document fields (e.g. system.quantity). Only values that differ from the
   * document's source are sent; returns changed:false when nothing differs.
   * options: Foundry update options passed along (e.g. a token's `animation`); `buxa` is always the gateway's.
   */
  function update(doc, changes, { context, options } = {}) {
    return enqueue(doc, async () => {
      const effective = pickDifferences(doc._source ?? {}, changes);
      if (!effective) return { ok: true, changed: false };
      return write(doc, effective, context, options);
    });
  }

  return { updateFlag, update, readFlag, pending: () => queues.size };
}

const isOperator = (v) => v !== null && typeof v === "object" && !Array.isArray(v) && ![Object.prototype, null].includes(Object.getPrototypeOf(v));

function pickDifferences(source, changes) {
  const out = {};
  for (const [key, value] of Object.entries(changes)) {
    const before = source?.[key];
    // Foundry operators (ForcedReplacement for a type change, ForcedDeletion) are class instances: passed as they are.
    if (isOperator(value)) out[key] = value;
    else if (isPlainObject(value) && isPlainObject(before)) {
      const inner = pickDifferences(before, value);
      if (inner) out[key] = inner;
    } else if (!deepEqual(before, value)) {
      out[key] = deepClone(value);
    }
  }
  return Object.keys(out).length ? out : null;
}
