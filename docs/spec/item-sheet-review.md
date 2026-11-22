# Item sheet review (owner request 2026-11-22)

Rendered with `node tools/preview-items-sparse.mjs` (12 cases: nothing, flavor only, short text, long text, one bonus,
one die, one resource, one effect, one ★ line, two small, bonus + text, a rich item) at 360 px and 300 px, real template
and Foundry CSS. Browser preview, not Foundry. The same card is the inventory hover card, so every fix shows there too.

## Functional
- **F1 Use on items that do nothing.** Every owned item gets a Use button, also a ring with a passive bonus, a belt
  with one ★ line, a letter. Using it spends nothing and posts a card with nothing on it. Use should show only when
  using does something (dice, "when used" changes, effects on use, charges, teaches a skill, stack rows, a recharge).
- **F2 The type label is said twice:** "Uncommon Ring" under the name and "Ring · 1 lb" in the footer.
- **F3 Taught-move icons use the browser's own `title` tooltip** (unstyled, slow, differs from every other Buxa hover).
- **F4 A lone section heading.** "Effects" and "When used" headings are printed for a single row; the heading is
  heavier than what it labels and reads like an unfinished list.

## Visual
- **V1 The header has a fixed 104 px minimum and a 118 px picture**, so on a small item the header is two thirds of
  the card and a gap opens between the subtitle and the divider.
- **V2 Four different ways to show a mechanic.** Bonus: small icon square, "+2 Strength". ★ line: star glyph, gold.
  Resource: caps heading then "Health +2d4" (label first, value after: the opposite order). Effect: 30 px framed icon
  and three lines of 12 px text. Damage: a big formula. Nothing tells damage, healing, buff and penalty apart at a glance
  except green/red text on some of them.
- **V3 Description and flavor look the same** (italic, grey, 14 px). A long rules text in italic grey is tiring to
  read; a short note looks like a footnote under an empty card.
- **V4 Dividers with nothing between them.** "Nothing" shows header, divider, "1 lb", a Use band. "Bonus + text"
  stacks divider, one line, divider, one line.
- **V5 The Use band** is a separate 60 px dark strip for one button.
- **V6 Effect rows use smaller text** (12-13 px) than every other line (15 px).
- Narrow (300 px): names wrap because the picture reserves 118 px; nothing clips, the lint passes.

## Tooltips
- The effect row hover card works (opens on hover/focus, the same card as effect chips).
- Bonus, die, resource and ★ lines carry their meaning in words beside the icon, so they need no tooltip (owner:
  no tooltips on what is already said).
- Icon-only things need one: taught moves (F3), custom line icons when the line has no label, the rarity FX itself
  never. To check in Foundry during the build: hover cards near the screen edge and on the 300 px sheet.
