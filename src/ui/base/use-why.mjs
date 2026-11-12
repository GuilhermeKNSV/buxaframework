import { notices } from "./notices.mjs";

/**
 * Says why an item use did not happen (items R23; effects R19, design m5/UseEffects). A closed target picker says
 * nothing; effect reasons are corner notices in the warning colour ("Target a token first. Nothing was spent.");
 * everything else stays a chip at the pointer.
 */
const CORNER = new Set(["no-target", "no-gm", "effect-failed", "limit"]);

export function explainUse(res, localize) {
  if (!res || res.ok !== false || !res.reason || res.reason === "cancelled") return;
  if (CORNER.has(res.reason)) {
    notices.toast({ text: `{name} ${localize(`BUXA.Item.WhyMore.${res.reason}`)}`.trim(), name: localize(`BUXA.Item.Why.${res.reason}`), color: "var(--bxf-warning)", warn: true });
    return;
  }
  notices.warn(localize(`BUXA.Item.Why.${res.reason}`));
}
