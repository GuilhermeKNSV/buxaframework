import { notices } from "./notices.mjs";
import { worldProgression } from "./formula-context.mjs";

/**
 * Says why an item use did not happen (items R23; effects R19, design m5/UseEffects). A closed target picker says
 * nothing; effect reasons are corner notices in the warning colour ("Target a token first. Nothing was spent.");
 * everything else stays a chip at the pointer.
 */
const CORNER = new Set(["no-target", "no-gm", "effect-failed", "limit"]);

const fill = (text, res) => String(text).replace(/\{(n|name)\}/g, (_, k) => res[k] ?? "");

/** The reason in words ("Not enough Mana.", "Ready again in 2 turns."). Special rules keep theirs with their other words. */
export function whyText(res, localize) {
  const own = `BUXA.Plus.Why.${res.reason}`;
  const paid = res.cost?.resource;
  const name = res.name ?? (paid ? worldProgression()?.resources?.find?.((r) => r.id === paid)?.label ?? paid : "");
  return fill(localize(own) === own ? localize(`BUXA.Item.Why.${res.reason}`) : localize(own), { ...res, name }).replace(/\s+\./g, ".");
}

export function explainUse(res, localize) {
  if (!res || res.ok !== false || !res.reason || res.reason === "cancelled") return;
  if (CORNER.has(res.reason)) {
    notices.toast({ text: `{name} ${localize(`BUXA.Item.WhyMore.${res.reason}`)}`.trim(), name: localize(`BUXA.Item.Why.${res.reason}`), color: "var(--bxf-warning)", warn: true });
    return;
  }
  notices.warn(whyText(res, localize));
}
