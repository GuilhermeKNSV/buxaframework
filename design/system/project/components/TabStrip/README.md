# TabStrip

Sheet pages and config groups. Labels in the `section` style on a `line` baseline; the active tab gets a 2px `accent` underline and `ink` text.

- Two sizes: 30px for sheet pages, 24px for groups inside a page.
- An optional count sits after the label in `caption` style.
- The active tab is remembered per window and restored after any re-render; clicking anywhere on the tab, including its count, selects it.
- Switching tabs never rebuilds the whole window and never discards unsaved inputs.
- Tab content changes instantly; hotbar tabs are the one place tabs slide (see Motion).
