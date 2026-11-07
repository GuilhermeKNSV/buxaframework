# ADR 0005 — Where data lives
Status: proposed
**Decision.** Item rules in Item flags; actor state split into per-domain Actor sub-flags; pouch contents are real items linked via dnd5e system.container + our placement flag; hotbar in User flags per actor; scene loot in Scene flags per pile; config split into small per-domain world settings; UI prefs in client settings. Every object has schemaVersion and rev.
**Why.** Verified: no document size cap but everything is broadcast; small per-domain writes keep renders and traffic low and avoid the legacy last-writer-wins giant setting.
