/** Tournament journal view (board 97). Filled in by the Tournament pass. */
export function createBracketView() {
  return { context: async () => ({ bracketHtml: "" }), wire: () => {} };
}
