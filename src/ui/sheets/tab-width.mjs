/**
 * The player sheet's width follows the open tab (owner 2026-11-09): Basic and Stats open at the normal width, the
 * Inventory tab (equipment beside the grid) wider. A width the user sets by resizing is remembered per tab for
 * as long as the sheet is open.
 */
export const TAB_WIDTHS = Object.freeze({ inventory: 1120 });
export const BASE_WIDTH = 860;

export function wireTabWidth(app) {
  const widths = {};
  let current = null;
  const activeTab = () => app.element?.querySelector("nav [data-bxf-tab].is-active")?.dataset.bxfTab ?? "basic";

  function fit(tab) {
    if (current && current !== tab) widths[current] = app.position.width;
    current = tab;
    const width = widths[tab] ?? TAB_WIDTHS[tab] ?? BASE_WIDTH;
    if (Math.abs((app.position.width ?? 0) - width) > 1) app.setPosition({ width });
  }

  // The tab click is handled first (tab-state); then the window follows.
  app.bxfScope.listen(app.element, "click", (e) => {
    if (e.target.closest?.("nav[data-bxf-tab-group] [data-bxf-tab]")) fit(activeTab());
  });
  // The remembered tab is applied in the first _onRender (after this): size the window right after it.
  requestAnimationFrame(() => fit(activeTab()));
}
