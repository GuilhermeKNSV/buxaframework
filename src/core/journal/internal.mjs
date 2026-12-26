const MODULE_ID = "buxaframework"; // core may not import data/ (same id as data/module.mjs)

/**
 * Buxa keeps skill trees on journal documents, in a folder of its own. They are storage, not journals: no list,
 * picker or sidebar shows them (owner 2026-12-22). Pure: works on a document or on its plain data.
 */
const flags = (doc) => (doc?._source?.flags ?? doc?.flags)?.[MODULE_ID];
export const isInternalFolder = (folder) => flags(folder)?.treesFolder === true;
export const isInternalJournal = (doc) => flags(doc)?.tree !== undefined || isInternalFolder(doc?.folder);
/** The journals people know about. */
export const realJournals = (journals) => [...(journals ?? [])].filter((j) => !isInternalJournal(j));
