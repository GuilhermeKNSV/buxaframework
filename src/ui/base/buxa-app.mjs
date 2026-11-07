import { applyTabs, handleTabClick } from "./tab-state.mjs";

/**
 * Base behavior for every Buxa ApplicationV2 window (ADR 0013):
 * - one lifecycle scope per window, disposed on close (no leaked listeners/timers),
 * - one delegated click listener for tabs; the active tab survives re-renders and reopening,
 * - event-bus subscriptions that re-render only the named parts.
 * Tab switching is pure DOM toggling: it never re-renders, so unsaved inputs stay.
 *
 * Subclasses declare:  static BXF_SUBSCRIPTIONS = [{ event, parts, filter(app, payload) }]
 *
 * @param {{ lifecycle, events, tabMemory }} services
 */
export function createBuxaAppMixin({ lifecycle, events, tabMemory }) {
  return (Base) =>
    class BuxaApp extends Base {
      #scope = null;

      /** Key for remembered UI state; documents use their uuid so state follows the document. */
      get bxfStateKey() {
        return this.document?.uuid ?? this.constructor.name;
      }

      get bxfScope() {
        return this.#scope;
      }

      async _onFirstRender(context, options) {
        await super._onFirstRender(context, options);
        this.#scope = lifecycle.scope(`${this.constructor.name}:${this.id}`);
        this.#scope.listen(this.element, "click", (event) => {
          handleTabClick(event, this.element, tabMemory, this.bxfStateKey);
        });
        for (const sub of this.constructor.BXF_SUBSCRIPTIONS ?? []) {
          this.#scope.add(
            events.on(sub.event, (payload) => {
              if (sub.filter && !sub.filter(this, payload)) return;
              this.render({ parts: sub.parts });
            })
          );
        }
      }

      async _onRender(context, options) {
        await super._onRender(context, options);
        applyTabs(this.element, tabMemory, this.bxfStateKey);
      }

      _onClose(options) {
        this.#scope?.dispose();
        this.#scope = null;
        super._onClose(options);
      }
    };
}
