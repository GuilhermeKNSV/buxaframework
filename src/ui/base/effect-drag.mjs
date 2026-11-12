/**
 * An effect being dragged out of the Effects list (M5-6). Browsers hide drag data until the drop, but they do show
 * its types: the list adds this type so a sheet can tell "an effect is over me", and keeps the name here for the hint.
 */
export const EFFECT_DRAG_TYPE = "application/x-buxa-effect";
export const effectDrag = { name: null };
