/**
 * Board 101 (owner 2026-11-29): features reach each other's services without wiring order mattering.
 * A feature provides itself once it is set up ("trees", "dna", "effects"); another asks for it when it acts.
 * Asking before it was provided gives null (the caller skips that step).
 */
const provided = new Map();
export const provideLink = (name, api) => { provided.set(name, api); };
export const linkOf = (name) => provided.get(name) ?? null;
