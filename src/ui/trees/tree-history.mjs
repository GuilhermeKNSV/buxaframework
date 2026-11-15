/**
 * One history line of a skill tree (board 60 D), e.g. "21:04 · Aria learned Iron Will (3)". Pure.
 * e: a progress log entry · ctx: { format, actorName(id), nodeName(id), curName(id), time(t) → "21:04" }
 */
export function historyLine(e, ctx) {
  const { format: F } = ctx;
  const who = ctx.actorName(e.a) ?? "?";
  const node = e.node ? ctx.nodeName(e.node) ?? "?" : "";
  const what = e.cur ? ctx.curName(e.cur) ?? "?" : "";
  const n = Number.isFinite(e.n) ? e.n : 0;
  const text = (() => {
    switch (e.k) {
      case "learn": return F(e.rank > 1 ? "BUXA.TreeLog.learnRank" : "BUXA.TreeLog.learn", { who, node, rank: e.rank });
      case "capstone": return F("BUXA.TreeLog.capstone", { who, node });
      case "refund": return F("BUXA.TreeLog.refund", { who, node });
      case "gmrank": return F("BUXA.TreeLog.gmrank", { who, node, rank: e.rank });
      case "gmtake": return F("BUXA.TreeLog.gmtake", { who, node });
      case "give": case "table": return F(n < 0 ? "BUXA.TreeLog.take" : "BUXA.TreeLog.give", { who, n: Math.abs(n), what: what || F(Math.abs(n) === 1 ? "BUXA.TreeLog.point" : "BUXA.TreeLog.points", {}) });
      case "item": return F("BUXA.TreeLog.item", { who, n, what: what || F(n === 1 ? "BUXA.TreeLog.point" : "BUXA.TreeLog.points", {}) });
      case "reset": return F("BUXA.TreeLog.reset", { who });
      case "swap": return F("BUXA.TreeLog.swap", { who, name: e.name ?? "?" });
      default: return "";
    }
  })();
  return { time: ctx.time(e.t), text, kind: e.k };
}
