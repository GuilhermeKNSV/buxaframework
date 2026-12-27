/**
 * Clicking a button right after typing: the field's "change" comes with the press, and a redraw then would replace the
 * button before the click lands. A window that redraws on "change" waits for this first.
 * → rest(): resolves at once, or after the click when a button is held down.
 */
export function pointerRest(root, scope) {
  let down = false;
  const waiting = [];
  const free = () => { down = false; for (const go of waiting.splice(0)) go(); };
  scope.listen(root, "pointerdown", () => { down = true; }, true);
  // The click is sent right after the release: let it through.
  for (const type of ["pointerup", "pointercancel"]) scope.listen(root.ownerDocument, type, () => { if (down) setTimeout(free, 0); }, true);
  scope.listen(root.ownerDocument.defaultView ?? globalThis, "blur", () => { if (down) free(); });
  return () => (down ? new Promise((go) => { waiting.push(go); }) : Promise.resolve());
}
