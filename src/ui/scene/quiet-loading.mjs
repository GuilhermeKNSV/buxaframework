/**
 * Foundry's "100% Loading <map>" bar stays away when a map or floor loads (owner 2026-12-26). A load that takes longer than a
 * moment shows as a thin line along the top, so a slow computer never looks stuck.
 * Verified V14: TextureLoader#load makes the bar before its first await (client/canvas/loader.mjs) and only calls bar.update().
 */
const SLOW = 700;
export function setupQuietLoading({ env }) {
  const loader = env.foundry.canvas.TextureLoader?.loader;
  if (!loader) return;
  let line = null, runs = 0;
  function quietBar() {
    let pct = 0, done = false;
    const draw = () => {
      line ??= Object.assign(env.document.createElement("div"), { className: "bxf bxf-loadline" });
      line.setAttribute("aria-hidden", "true");
      if (!line.isConnected) { env.document.body.append(line); runs = 0; }
      line.style.transform = `scaleX(${Math.max(0.04, pct)})`;
    };
    let shown = false;
    const timer = env.setTimeout(() => { if (done) return; shown = true; draw(); runs += 1; }, SLOW);
    const finish = () => { if (done) return; done = true; env.clearTimeout(timer); if (shown && (runs -= 1) <= 0) line?.remove(); };
    return { update: ({ pct: p } = {}) => { pct = p ?? pct; if (pct >= 1) finish(); else if (shown) draw(); }, finish };
  }
  const load = loader.load;
  loader.load = function (sources, options = {}) {
    const n = env.ui?.notifications;
    if (options.message !== "SCENE.Loading" || !n) return load.call(this, sources, options);
    let bar = null;
    const info = n.info;
    n.info = (text, o) => (o?.progress ? (bar = quietBar()) : info.call(n, text, o));
    let run;
    try { run = load.call(this, sources, options); } finally { delete n.info; if (n.info !== info) n.info = info; }
    return run.finally(() => bar?.finish());
  };
}
