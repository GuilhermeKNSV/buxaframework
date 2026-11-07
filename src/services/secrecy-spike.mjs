/**
 * M1 spike for ADR 0010: does the Foundry server refuse compendium reads to players
 * whose pack ownership is NONE? Dev tool, run by hand from the console:
 *   GM:     await game.modules.get("buxaframework").api.secrecySpike.setup()
 *   Player: await game.modules.get("buxaframework").api.secrecySpike.probe()
 *   GM:     await game.modules.get("buxaframework").api.secrecySpike.cleanup()
 */
const LABEL = "Buxa Secrecy Spike";
const MARKER = "BUXA-SECRET-7f3a";

export function createSecrecySpike({ game, CONFIG, foundry }) {
  const findPack = () => game.packs.find((p) => p.metadata.label === LABEL && p.metadata.packageType === "world");

  async function setup() {
    if (!game.user.isGM) return "Run setup as the GM.";
    let pack = findPack();
    if (!pack) {
      const Collection = foundry.documents.collections.CompendiumCollection;
      pack = await Collection.createCompendium({ label: LABEL, type: "Item" });
    }
    await pack.configure({ ownership: { PLAYER: "NONE", TRUSTED: "NONE", ASSISTANT: "OWNER" } });
    const index = await pack.getIndex();
    if (!index.size) {
      await CONFIG.Item.documentClass.create(
        { name: `Secret item ${MARKER}`, type: "loot", system: { description: { value: `<p>${MARKER}</p>` } } },
        { pack: pack.collection }
      );
    }
    return `Spike pack ready: ${pack.collection} (players: NONE). Now log in as a player and run probe().`;
  }

  async function probe() {
    const lines = [`Buxa secrecy probe as ${game.user.name} (GM: ${game.user.isGM})`];
    const collection = findPack()?.collection ?? game.packs.contents.map((p) => p.collection).find((c) => c.includes("buxa-secrecy-spike"));
    const leaks = (data) => JSON.stringify(data ?? "").includes(MARKER);
    const attempt = async (name, fn) => {
      try {
        const data = await fn();
        lines.push(`${leaks(data) ? "LEAK " : "safe "} ${name}: ${leaks(data) ? "secret received" : "no secret"}`);
      } catch (err) {
        lines.push(`safe  ${name}: refused (${err.message})`);
      }
    };
    lines.push(`pack known to this client: ${collection ?? "no (not in game.packs)"}`);
    const guessed = collection ?? "world.buxa-secrecy-spike";
    const pack = game.packs.get(guessed);
    if (pack) {
      await attempt("pack.getIndex()", () => pack.getIndex({ fields: ["system.description.value"] }));
      await attempt("pack.getDocuments()", () => pack.getDocuments());
    }
    const Item = CONFIG.Item.documentClass;
    await attempt("direct database request", () => Item.database.get(Item, { pack: guessed, query: {} }));
    await attempt("direct index request", () => Item.database.get(Item, { pack: guessed, query: {}, index: true, indexFields: ["name", "system.description.value"] }));
    const report = lines.join("\n");
    console.log(report);
    return report;
  }

  async function cleanup() {
    if (!game.user.isGM) return "Run cleanup as the GM.";
    const pack = findPack();
    if (!pack) return "Nothing to clean up.";
    await pack.deleteCompendium();
    return "Spike pack deleted.";
  }

  return { setup, probe, cleanup };
}
