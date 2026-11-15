/**
 * Shared trees, the party view (board 60 D): small portraits under each learned node (who learned it) and a green
 * "+N" on nodes the party suggests. Drawn over the sheet's tree canvas through its `decorate` hook.
 * deps: { env } · the view v = trees.view(...) of a shared tree.
 */
export function createSheetParty({ env }) {
  const pics = new Map(); // img url → HTMLImageElement (loaded once; a load redraws)

  const picOf = (src, redraw) => {
    if (!src) return null;
    let im = pics.get(src);
    if (!im) { im = new env.Image(); im.onload = () => redraw(); im.src = src; pics.set(src, im); }
    return im.complete && im.naturalWidth ? im : null;
  };

  /** Who learned each node: node → [actor] (ledger order, once each). */
  function learners(v) {
    const out = new Map();
    for (const e of v.prog.ledger) {
      const a = e.actor && env.game.actors.get(e.actor);
      if (!a) continue;
      const list = out.get(e.node) ?? [];
      if (!list.includes(a)) list.push(a);
      out.set(e.node, list);
    }
    return out;
  }

  function decorate(ctx, g, v, redraw) {
    if (v.tree.progress !== "shared" || g.scale < 0.3) return;
    const who = learners(v);
    const k = Math.max(16, Math.min(22, 20 * g.scale));
    for (const n of Object.values(v.tree.nodes)) {
      const people = who.get(n.id);
      const votes = v.prog.votes?.[n.id]?.length ?? 0;
      if (!people && !votes) continue;
      const [x, y] = g.toScreen(n.x, n.y);
      const half = g.size(n) / 2;
      if (people) {
        people.slice(0, 4).forEach((a, i) => {
          // A column on the node's left (the rank badge is bottom-right, the start mark on top).
          const px = x - half - k - 5;
          const py = y - half + i * (k + 2);
          ctx.fillStyle = "#0a0c16";
          ctx.fillRect(px - 1, py - 1, k + 2, k + 2);
          const im = picOf(a.img, redraw);
          if (im) ctx.drawImage(im, px, py, k, k); else { ctx.fillStyle = "#46526f"; ctx.fillRect(px, py, k, k); }
        });
      }
      if (votes) {
        const text = `+${votes}`;
        ctx.font = `700 ${Math.max(11, Math.round(k * 0.62))}px sans-serif`;
        const w = ctx.measureText(text).width + 8;
        ctx.fillStyle = "#3f9d63";
        ctx.fillRect(x - half - 4, y - half - k * 0.9, w, k * 0.8);
        ctx.fillStyle = "#ffffff";
        ctx.textBaseline = "middle";
        ctx.fillText(text, x - half, y - half - k * 0.5);
      }
    }
  }

  /** The card's party part: who suggests it, and whether this character does. */
  function card(v, id, actor) {
    if (v.tree.progress !== "shared") return null;
    const votes = v.prog.votes?.[id] ?? [];
    const names = votes.map((a) => env.game.actors.get(a)?.name).filter(Boolean);
    return { names, mine: votes.includes(actor.id), can: (v.prog.ranks[id] ?? 0) < (v.tree.nodes[id]?.ranks.length ?? 0) };
  }

  return { decorate, card };
}
