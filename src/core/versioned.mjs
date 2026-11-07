/**
 * Reads a stored object only if it carries a supported schemaVersion (ADR 0001).
 * Legacy or unknown data is treated as absent and never interpreted. Pure: never writes.
 * @param {unknown} stored
 * @param {number[]} supportedVersions
 * @returns {{ ok: true, value: object, version: number } | { ok: false, reason: "missing" | "unversioned" | "unknown-version" }}
 */
export function readVersioned(stored, supportedVersions) {
  if (stored === undefined || stored === null) return { ok: false, reason: "missing" };
  if (typeof stored !== "object" || Array.isArray(stored)) return { ok: false, reason: "unversioned" };
  const version = stored.schemaVersion;
  if (!Number.isInteger(version)) return { ok: false, reason: "unversioned" };
  if (!supportedVersions.includes(version)) return { ok: false, reason: "unknown-version" };
  return { ok: true, value: stored, version };
}
