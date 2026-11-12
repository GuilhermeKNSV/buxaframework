import { MODULE_ID } from "../data/module.mjs";
import { SETTING_DEFINITIONS } from "../data/settings.mjs";
import { createLogger } from "./logger.mjs";
import { createEventBus } from "./events.mjs";
import { createLifecycle } from "./lifecycle.mjs";
import { createWriteGateway } from "./write-gateway.mjs";
import { createAuthority } from "./authority.mjs";
import { createSettingsRegistry } from "./settings-registry.mjs";
import { createJournal } from "./journal.mjs";
import { runTransaction } from "./transactions.mjs";

/**
 * Builds the foundation services from Foundry's globals (passed in as `env`).
 * Called once in `init`; `start()` runs in `ready` when sockets and settings are live.
 */
export function createRuntime(env, { notifyError = null } = {}) {
  const { game, foundry, ui } = env;
  let registry;
  const logger = createLogger({
    isDebug: () => registry?.get("debug") === true,
    // Buxa's own notices once they are installed (main.mjs), Foundry's before that.
    notify: (message) => (notifyError ? notifyError(message) : ui.notifications?.error(message))
  });
  registry = createSettingsRegistry({
    settings: game.settings,
    moduleId: MODULE_ID,
    definitions: SETTING_DEFINITIONS,
    localize: (key) => game.i18n.localize(key),
    logger,
    // Open windows that show a setting redraw when it changes (event "setting.changed").
    onChange: (key, value) => events.emit("setting.changed", { key, value })
  });
  const events = createEventBus({ logger });
  const lifecycle = createLifecycle({ env, logger });
  const gateway = createWriteGateway({
    moduleId: MODULE_ID,
    deleteOperator: () => new foundry.data.operators.ForcedDeletion(),
    logger
  });
  const authority = createAuthority({
    socket: { emit: (...a) => game.socket.emit(...a), on: (...a) => game.socket.on(...a) },
    channel: `module.${MODULE_ID}`,
    getUser: () => game.user,
    getActiveGM: () => game.users.activeGM,
    newId: () => foundry.utils.randomID(),
    env,
    logger
  });
  const journal = createJournal({ registry, authority, getUser: () => game.user, logger });

  return {
    logger,
    registry,
    events,
    lifecycle,
    gateway,
    authority,
    journal,
    transaction: (name, steps) => runTransaction(name, steps, { journal, logger }),
    init() {
      registry.register();
    },
    start() {
      authority.start();
      registry.get("journal");
      if (registry.safeMode && game.user.isGM) {
        ui.notifications?.warn(game.i18n.localize("BUXA.SafeMode.Warning"), { permanent: true });
      }
    }
  };
}
