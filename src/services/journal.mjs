import { JOURNAL_LIMIT } from "../data/settings.mjs";

/**
 * GM "needs review" journal for transactions whose rollback could not finish.
 * World settings are GM-write only, so players route entries through the authority channel.
 */
export function createJournal({ registry, authority, getUser, now = () => Date.now(), logger }) {
  // One append at a time: two reports arriving together would both read the old list and the second save would drop the first.
  let queue = Promise.resolve();
  function append(entry) {
    const run = queue.then(() => {
      const current = registry.get("journal");
      const entries = [...current.entries, { ...entry, at: now() }].slice(-JOURNAL_LIMIT);
      return registry.set("journal", { entries });
    });
    queue = run.catch(() => {});
    return run;
  }

  authority.register("journal.record", async ({ payload, senderId }) => {
    await append({ ...sanitize(payload), reportedBy: senderId });
    return true;
  });

  async function record(entry) {
    logger?.warn("transaction needs review", entry);
    if (getUser().isGM) return append({ ...sanitize(entry), reportedBy: getUser().id });
    const res = await authority.request("journal.record", sanitize(entry));
    if (!res.ok) logger?.error("could not send the review entry to the GM", res.error);
    return res;
  }

  return { record, entries: () => registry.get("journal").entries };
}

function sanitize(entry) {
  return {
    transaction: String(entry?.transaction ?? "").slice(0, 100),
    failedStep: String(entry?.failedStep ?? "").slice(0, 100),
    unresolved: Array.isArray(entry?.unresolved) ? entry.unresolved.map((s) => String(s).slice(0, 100)).slice(0, 20) : [],
    message: String(entry?.message ?? "").slice(0, 500)
  };
}
