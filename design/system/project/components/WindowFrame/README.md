# WindowFrame

The shell every Buxa window uses: a 30px header bar on `surface-0` with the title in the `window-title` style, and a `surface-1` body framed by a 1px `line-strong` border, `shadow-bevel` and `shadow-window`.

- Square corners (`radius-0`). No decorative corners.
- Header controls are 22px icon buttons in `metal`, gaining an outline on hover. Only controls that apply are shown.
- The title truncates with an ellipsis on narrow windows; controls never wrap.
- Body padding is `space-4`; sections are separated by a `section` label with a `line` rule.
- In Foundry this styles ApplicationV2's own header and `.window-content`; the consumer provides the content.
