/**
 * Multi-step operations with compensation (ADR 0006).
 * Prefer Foundry's all-or-nothing `foundry.documents.modifyBatch` when every step is a plain
 * create/update/delete; use this helper when steps need logic between them.
 *
 * steps: [{ name, run: async (ctx) => any, undo?: async (ctx, runResult) => void }]
 * If a step fails, completed steps are undone in reverse order. An undo that fails is recorded
 * in the journal ("needs review") so the GM can fix it; it is never silently ignored.
 */
export async function runTransaction(name, steps, { journal, logger } = {}) {
  const done = [];
  const ctx = {};
  for (const step of steps) {
    try {
      const result = await step.run(ctx);
      done.push({ step, result });
    } catch (error) {
      logger?.warn(`transaction "${name}" failed at "${step.name}", rolling back`, error);
      const unresolved = [];
      for (const { step: s, result } of done.reverse()) {
        if (!s.undo) continue;
        try {
          await s.undo(ctx, result);
        } catch (undoError) {
          unresolved.push(s.name);
          logger?.error(`transaction "${name}": undo of "${s.name}" failed`, undoError);
        }
      }
      if (unresolved.length) {
        try {
          await journal?.record({ transaction: name, failedStep: step.name, unresolved, message: String(error?.message ?? error) });
        } catch (journalError) {
          logger?.error(`transaction "${name}": could not record the unfinished rollback`, journalError);
        }
      }
      return { ok: false, failedStep: step.name, error, rolledBack: unresolved.length === 0, unresolved };
    }
  }
  return { ok: true, ctx };
}
