/** Map journal view (board 97). Filled in by the Map journal pass. */
export function createMapView() {
  return { context: async () => ({ mapHtml: "" }), wire: () => {} };
}
