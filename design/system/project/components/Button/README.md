# Button

A 28px square-cornered button: `surface-2` fill, 1px `line-strong` border, `shadow-bevel`, label in `label` style.

- **Default** for ordinary actions; **primary** (`accent` fill, `accent-ink` text) for the one main action in a window, at most one per view; **quiet** for Cancel and secondary actions; **danger** text in `invalid` for destructive actions, which always ask for confirmation in the window itself.
- **Icon** buttons are 28×28 and need an accessible label.
- Hover lifts to `surface-3`; keyboard focus shows a 2px `focus` ring 2px outside.
- Disabled buttons drop the bevel and use `ink-faint`. Prefer hiding actions that do not apply over disabling them.
