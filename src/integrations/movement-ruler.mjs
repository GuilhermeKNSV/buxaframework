import { moveSummary, speedFor } from "../core/combat/movement.mjs";

/**
 * Buxa movement ruler (board 42; owner 2026-11-13: "remodel with less bloat … without the colours").
 * Extends whatever token ruler the system set (dnd5e: TokenRuler5e, which colours by speed), and while the setting is
 * on: no coloured grid squares, one neutral line (walked this turn faint, the new move solid), small dots, and one
 * label at the end of the path: this move, walked before it, and the turn total against the speed (red when over).
 * Foundry already keeps the movement history per turn; Buxa only shows it. Setting off: the system's ruler as it was.
 * Verified: client/canvas/placeables/tokens/ruler.mjs (refresh: history = "passed", the move = "planned";
 * _getGridHighlightStyle / _getSegmentStyle / _getWaypointStyle / _getWaypointLabelContext; WAYPOINT_LABEL_TEMPLATE;
 * labels positioned with --position-x / --position-y / --ui-scale), dnd5e TokenRuler5e (movement.speeds).
 *
 * deps: { env, enabled() → boolean, template: path of the label template }
 */
export const LINE = 0xe8ecf3;

export function installMovementRuler({ env, enabled, template }) {
  const Base = env.CONFIG.Token.rulerClass;
  if (!Base?.prototype?._getWaypointLabelContext) return null;
  const fmt = (n) => (Math.round(n * 100) / 100).toLocaleString(env.game.i18n.lang);

  class BuxaTokenRuler extends Base {
    static get WAYPOINT_LABEL_TEMPLATE() { return enabled() ? template : Base.WAYPOINT_LABEL_TEMPLATE; }

    _getGridHighlightStyle(waypoint, offset) {
      return enabled() ? { alpha: 0 } : super._getGridHighlightStyle(waypoint, offset);
    }

    _getSegmentStyle(waypoint) {
      if (!enabled()) return super._getSegmentStyle(waypoint);
      if (!waypoint.actionConfig?.visualize) return { width: 0 };
      const s = env.canvas.dimensions.uiScale;
      return { width: 3 * s, color: LINE, alpha: waypoint.stage === "passed" ? 0.4 : waypoint.unreachable ? 0.35 : 0.95 };
    }

    _getWaypointStyle(waypoint) {
      if (!enabled()) return super._getWaypointStyle(waypoint);
      const base = super._getWaypointStyle(waypoint);
      if (!base?.radius) return base;
      const s = env.canvas.dimensions.uiScale;
      return { radius: 4 * s, shape: "circle", color: LINE, alpha: waypoint.stage === "passed" ? 0.45 : 1 };
    }

    _getWaypointLabelContext(waypoint, state) {
      if (!enabled()) return super._getWaypointLabelContext(waypoint, state);
      // One label, at the end of the path (Foundry puts one at every turn of the path).
      // The token's own history path ends in a "passed" waypoint: no label there (only the move being made has one).
      if (waypoint.next || !waypoint.previous || waypoint.stage === "passed") return undefined;
      const actor = this.token?.actor;
      const fallback = env.CONFIG.DND5E?.movementTypes?.[waypoint.action];
      const speed = waypoint.actionConfig?.teleport || actor?.system?.isCreature === false ? null
        : speedFor(actor?.system?.attributes?.movement?.speeds, waypoint.action, { walkFallback: !fallback || fallback.walkFallback === true });
      const sum = moveSummary(waypoint, speed);
      if (sum.total <= 0) return undefined;
      const units = env.canvas.grid.units ?? "";
      return {
        cssClass: [waypoint.hidden ? "is-secret" : "", sum.over ? "is-over" : "", waypoint.unreachable ? "is-blocked" : ""].filter(Boolean).join(" "),
        position: { x: waypoint.center.x, y: waypoint.center.y + 0.5 * this.token.h + 12 * env.canvas.dimensions.uiScale },
        uiScale: env.canvas.dimensions.uiScale,
        units, secret: waypoint.hidden === true,
        move: fmt(sum.move), walked: sum.walked > 0 ? fmt(sum.walked) : null,
        total: fmt(sum.total), speed: sum.speed ? fmt(sum.speed) : null
      };
    }
  }

  env.CONFIG.Token.rulerClass = BuxaTokenRuler;
  return BuxaTokenRuler;
}
