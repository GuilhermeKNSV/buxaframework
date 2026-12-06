import { describe, it, expect } from "vitest";
import { tokenPointFor } from "../src/ui/base/token-point.mjs";

// A pickup notice rising over a hidden token would show players where that token stands.
function envWith({ isGM, hidden }) {
  const actor = { id: "a1" };
  const tok = { actor, destroyed: false, center: { x: 150, y: 150 }, document: { y: 100, hidden } };
  const env = {
    game: { user: { isGM } },
    canvas: { ready: true, tokens: { controlled: [], placeables: [tok] }, clientCoordinatesFromCanvas: (p) => ({ ...p }) }
  };
  return { env, actor, tok };
}

describe("pickup notice point: hidden tokens", () => {
  it("gives no point for a player when the given token is hidden", () => {
    const { env, actor, tok } = envWith({ isGM: false, hidden: true });
    expect(tokenPointFor(env)(actor, tok)).toBeNull();
  });
  it("gives no point for a player when the found token is hidden", () => {
    const { env, actor } = envWith({ isGM: false, hidden: true });
    expect(tokenPointFor(env)(actor)).toBeNull();
  });
  it("still points at a hidden token for the GM", () => {
    const { env, actor, tok } = envWith({ isGM: true, hidden: true });
    expect(tokenPointFor(env)(actor, tok)).toEqual({ x: 150, y: 100 });
  });
  it("points at a visible token for a player", () => {
    const { env, actor } = envWith({ isGM: false, hidden: false });
    expect(tokenPointFor(env)(actor)).toEqual({ x: 150, y: 100 });
  });
});
