# Orb

Round resource gauge for the hotbar (the only round element, `radius-orb`). A liquid in `orb-health` or `orb-mana` fills to the current fraction with a slow surface wave; a small highlight and an inset shadow give depth.

- Value `current / max` in `stat-number`, centered with a dark text shadow. In the full hotbar design (M8) the label follows the orb's rim.
- Level changes animate the liquid height over 400ms; numbers update in place without replaying any entrance animation.
- Reduced motion: the wave stops; level changes are instant.
