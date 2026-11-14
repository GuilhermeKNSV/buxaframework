/**
 * Sound channels each player sets once in Equalize sound (board 58 A, owner 2026-11-14). Pure.
 * Music, Ambience and Interface are Foundry's own client volumes (core.globalPlaylistVolume / globalAmbientVolume /
 * globalInterfaceVolume, stored as gain 0–1 and shown through AudioHelper's curve, order 1.5). Boss showcase is Buxa's
 * and is a share of the music volume (the showcase music plays in the music channel).
 */
export const SOUND_CHANNELS = Object.freeze([
  { id: "music", ns: "core", key: "globalPlaylistVolume", context: "music", test: "sounds/combat/epic-start-horn.ogg", icon: "music" },
  { id: "ambience", ns: "core", key: "globalAmbientVolume", context: "environment", test: "sounds/drums.wav", icon: "wave" },
  { id: "interface", ns: "core", key: "globalInterfaceVolume", context: "interface", test: "sounds/dice.wav", icon: "speaker" },
  { id: "showcase", ns: "buxaframework", key: "showcaseVolume", context: "music", test: "sounds/combat/epic-start-3hit.ogg", icon: "star" }
]);

/** Foundry's slider curve: what the player sees (0–1) ↔ the stored gain. */
export const ORDER = 1.5;
export const toGain = (input) => Math.pow(Math.max(0, Math.min(1, Number(input) || 0)), ORDER);
export const toInput = (gain) => Math.pow(Math.max(0, Math.min(1, Number(gain) || 0)), 1 / ORDER);
/** The percentage shown on a card. */
export const percentOf = (gain) => Math.round(toInput(gain) * 100);
