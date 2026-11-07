# ADR 0013 — Own ApplicationV2 sheets, part renders, delegated pointer control
Status: proposed
**Decision.** Own ActorSheetV2/ItemSheetV2 (not extending dnd5e sheets); one registration module; part re-renders driven by the event bus; tab state restored; one pointer controller per board; no render during drag; CSS layers + tokens + component kit.
**Why.** Fixes legacy full re-renders, listener leaks and the registerSheet crash.
