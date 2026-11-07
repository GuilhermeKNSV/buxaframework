# NumberField

Compact numeric input (26px) on `surface-0` with a `line-strong` border and `radius-1`; numbers in `stat-number` style, right-aligned, tabular.

- **Additive mode** (attribute points): the field starts blank with a "+ add" placeholder; typing 10 and confirming adds 10, and the field clears again. The resulting value is shown beside it, with a preview arrow while typing.
- **Set mode** (quantities, limits): shows the current value and replaces it.
- Invalid input turns the border `invalid` and shows a one-line reason below in `caption` style; nothing is saved until it is valid.
- Focus ring is 2px `focus`.
