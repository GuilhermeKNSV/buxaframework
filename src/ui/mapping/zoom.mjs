/** The editor covers the map's edges with its panels, so there the camera may go twice as far out as Foundry allows. */
export function createZoomOut({ env }) {
  const view = env.CONFIG.Canvas;
  let before = null;
  /** Foundry's own limit (Canvas##getDimensions): the whole scene and one square around it. */
  const limit = (d) => Math.min(env.innerWidth / (d.width + 2 * d.size), env.innerHeight / (d.height + 2 * d.size), 1);
  return {
    on() {
      const d = env.canvas.dimensions;
      if (before || !d) return;
      before = { min: view.minZoom };
      // In CONFIG too: Foundry measures again on every change of floor.
      d.scale.min = view.minZoom = d.scale.min / 2;
    },
    off() {
      if (!before) return;
      view.minZoom = before.min;
      const d = env.canvas.dimensions;
      if (d) d.scale.min = before.min ?? limit(d);
      before = null;
      if (d && env.canvas.ready && env.canvas.stage.scale.x < d.scale.min) env.canvas.pan({ scale: d.scale.min });
    }
  };
}
