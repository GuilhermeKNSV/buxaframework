import { MODULE_ID } from "../../data/module.mjs";
import { createParty } from "../../services/party.mjs";
import { createPartySheetClass } from "./party-sheet.mjs";
import { installMyButton } from "../hud/my-button.mjs";
import { installPlayerStrip } from "../hud/player-strip.mjs";
import { notices } from "../base/notices.mjs";
import { createPartyPeople } from "./party-people.mjs";
import { createPartyTrees } from "./party-trees.mjs";
import { setupPartyClaims } from "./party-claims.mjs";
import { setupCity } from "../city/city-setup.mjs";
import { setupCityMaps } from "../city/city-maps.mjs";
import { wireHeldItems } from "../base/held-items.mjs";
import { createPartyCities } from "./party-cities.mjs";

/**
 * The shared Party Sheet (board 64): the party service, the party storage's own size, "Pick up" in the party storage's
 * item menu, the Party button above My settings, and the sheet's tabs.
 * deps: { env, gateway, authority, BuxaAppMixin, registry, inventory, sheets ({ invTab, floating }), transfers,
 *         askQuantity(item), progression (optional: the player strip over the Party button), trees (services/trees, optional), treeSheet (ui/trees/sheet-trees, optional), itemUse (optional),
 *         loot, logger and myActor (optional: cities) }
 */
export function setupParty({ env, gateway, authority = null, BuxaAppMixin, registry, inventory, sheets, transfers, askQuantity, trees = null, treeSheet = null, itemUse = null, progression = null, events = null, loot = null, logger = null, myActor = null }) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const party = createParty({
    gateway,
    docs: {
      find: () => [...(env.game.actors ?? [])].find((a) => a._source?.flags?.[MODULE_ID]?.party) ?? null,
      create: (data) => env.getDocumentClass("Actor").create(data)
    },
    isGM: () => env.game.user?.isGM === true,
    getConfig: () => registry.get("inventory")
  });
  inventory.setActorConfig(party.inventoryConfig);
  // Board 82 (A): one player moves a party item at a time; the others see who.
  if (authority) sheets.invTab?.setClaims?.(setupPartyClaims({ env, authority, party }));
  // Board 81: the party wears its own layout (Vehicle, Cargo…), not a person's.
  inventory.setActorLayout((a) => (party.isParty(a) ? registry.get("partyEquipment") : null));

  // Right-click an item in the party storage → Pick up (to your own character; a stack asks how many).
  sheets.invTab?.setExtraMenu({
    entries(sheet) {
      const me = env.game.user?.character;
      if (!party.isParty(sheet.actor) || !me) return [];
      return [{ key: "pickup", label: L("BUXA.Party.PickUp"), detail: F("BUXA.Party.PickUpDetail", { name: me.name }) }];
    },
    async run(sheet, key, doc) {
      if (key !== "pickup") return;
      const me = env.game.user?.character;
      if (!me) return;
      const quantity = await askQuantity(doc);
      if (!quantity) return;
      const r = await transfers.give({ itemUuid: doc.uuid, targetUuid: me.uuid, quantity });
      if (!r.ok) notices.warn(L(`BUXA.Loot.Why.${r.reason}`));
    }
  });

  const city = loot?.buttonShop && authority ? setupCity({ env, gateway, authority, BuxaAppMixin, registry, inventory, progression, loot, events, logger, myActor: myActor ?? (() => env.game.user?.character ?? null) }) : null;
  if (loot && inventory) wireHeldItems({ env, inventory, loot, myActor: myActor ?? (() => env.game.user?.character ?? null), bagWindows: () => sheets.bagWindows, say: (r) => notices.warn(L(env.game.i18n.has(`BUXA.Loot.Why.${r}`) ? `BUXA.Loot.Why.${r}` : `BUXA.City.Why.${r}`)) });
  if (city) setupCityMaps({ env, gateway, registry, city, zonesPage: sheets.zonesPage });
  const built = {
    cities: city ? createPartyCities({ env, city }) : null,
    people: createPartyPeople({ env, party, authority, itemUse }),
    trees: createPartyTrees({ env, party, trees, treeSheet })
  };
  const PartySheet = createPartySheetClass(env.foundry.applications, BuxaAppMixin, { env, party, inventory, progression, invTab: sheets.invTab, floating: sheets.floating, tabs: built });
  const open = () => PartySheet.open();

  env.Hooks.once("ready", async () => {
    // Only the active GM makes the party actor: two GMs logged in at once must not make two.
    if (env.game.user?.isActiveGM === true) await party.ensure();
    installMyButton({ env, open, label: L("BUXA.Party.Button"), icon: "fa-flag", above: 1, cls: "bxf-party-btn" });
    // Owner 2026-12-24: the players' characters over it, to follow them.
    if (progression) {
      const strip = installPlayerStrip({ env, registry, progression, above: 2 });
      events?.on("setting.changed", (p) => { if (["playerStrip", "progression"].includes(p?.key)) strip.draw(); });
    }
  });
  return { party, open, PartySheet, city };
}
