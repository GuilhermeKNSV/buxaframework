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
// Owner 2026-11-13: one green line, solid; the part already walked this turn fainter.
export const LINE = 0x4fc26a;
export const EDGE = 0x0b140d;

export function installMovementRuler({ env, enabled, template }) {
  const Base = env.CONFIG.Token.rulerClass;
  if (!Base?.prototype?._getWaypointLabelContext) return null;
  const fmt = (n) => (Math.round(n * 100) / 100).toLocaleString(env.game.i18n.lang);
  let warned = false;

  class BuxaTokenRuler extends Base {
    static get WAYPOINT_LABEL_TEMPLATE() { return enabled() ? template : Base.WAYPOINT_LABEL_TEMPLATE; }

    _configureOutline() {
      if (!enabled()) return super._configureOutline();
      return { thickness: 1.5 * env.canvas.dimensions.uiScale, color: EDGE };
    }

    _getGridHighlightStyle(waypoint, offset) {
      return enabled() ? { alpha: 0 } : super._getGridHighlightStyle(waypoint, offset);
    }

    _getSegmentStyle(waypoint) {
      if (!enabled()) return super._getSegmentStyle(waypoint);
      if (!waypoint.actionConfig?.visualize) return { width: 0 };
      const s = env.canvas.dimensions.uiScale;
      return { width: 5 * s, color: LINE, alpha: waypoint.stage === "passed" ? 0.45 : waypoint.unreachable ? 0.3 : 1 };
    }

    _getWaypointStyle(waypoint) {
      if (!enabled()) return super._getWaypointStyle(waypoint);
      const base = super._getWaypointStyle(waypoint);
      if (!base?.radius) return base;
      const s = env.canvas.dimensions.uiScale;
      return { radius: 5 * s, shape: "circle", color: LINE, alpha: waypoint.stage === "passed" ? 0.5 : 1 };
    }

    _getWaypointLabelContext(waypoint, state) {
      if (!enabled()) return super._getWaypointLabelContext(waypoint, state);
      try { return this.#label(waypoint); } catch (error) {
        if (!warned) { warned = true; console.error("Buxa | movement ruler label failed; using the system label", error); }
        return super._getWaypointLabelContext(waypoint, state);
      }
    }

    /**
     * One label per path, at its end. The path already walked (shown when the token is hovered or selected) says how far
     * it moved this turn; a move being planned says the new total and "+N" for this move. While this user plans a move
     * for the token, the walked path gets no label of its own (one label, at the end of the move).
     */
    #label(waypoint) {
      if (waypoint.next || !waypoint.previous) return undefined;
      const walkedPath = waypoint.stage === "passed";
      if (walkedPath && env.game.user && env.game.user.id in (this.token?._plannedMovement ?? {})) return undefined;
      const actor = this.token?.actor;
      const fallback = env.CONFIG.DND5E?.movementTypes?.[waypoint.action];
      const speed = waypoint.actionConfig?.teleport || actor?.system?.isCreature === false ? null
        : speedFor(actor?.system?.attributes?.movement?.speeds, waypoint.action, { walkFallback: !fallback || fallback.walkFallback === true });
      const sum = moveSummary(waypoint, speed);
      if (sum.total <= 0) return undefined;
      const move = walkedPath ? 0 : sum.move;
      const units = env.canvas.grid.units ?? "";
      return {
        cssClass: [waypoint.hidden ? "is-secret" : "", sum.over ? "is-over" : "", waypoint.unreachable ? "is-blocked" : "", walkedPath ? "is-walked" : ""].filter(Boolean).join(" "),
        position: { x: waypoint.center.x, y: waypoint.center.y + 0.5 * this.token.h + 10 * env.canvas.dimensions.uiScale },
        uiScale: env.canvas.dimensions.uiScale,
        units, secret: waypoint.hidden === true,
        total: fmt(sum.total), speed: sum.speed ? fmt(sum.speed) : null,
        move: move > 0 ? fmt(move) : null, walked: !walkedPath && sum.walked > 0 ? fmt(sum.walked) : null
      };
    }
  }

  env.CONFIG.Token.rulerClass = BuxaTokenRuler;
  return BuxaTokenRuler;
}
