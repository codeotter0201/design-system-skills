# Motion in proposals

The Motion section of the project's `DESIGN.md` governs finished components. This file helps decide what a proposal should move, and how to check it.

## Give every animation a job

Remove any animation that does none of these:

| Job | Example |
|---|---|
| This is the same thing | An item changes shape and place when the view switches, instead of being redrawn |
| Your action worked | A finished item is ticked, leaves, and the total changes with it |
| This is inside that | A group grows to fill the view and shows its parts |
| This is how it is made up | On first load, items move from their original order into their groups |

## Building it

- For movement that repeats or may change halfway, continue from the current position and speed, for example with a spring. Do not restart from the beginning.
- For simple appearance and color changes, a CSS transition is enough.
- Keep responses short. As a starting point: about 0.2 s for press and color, 0.3–0.4 s for swapped content, up to 0.7 s for rearranging a whole chart. The values in `DESIGN.md` take precedence.
- Move leaving items to the lowest layer and fade them, so they do not cover what stays.
- Play an entrance once. A replay button belongs in a proposal, not in the product.
- Move with transforms, and do not stretch text while a container changes size.
- When a control disappears because the view changed, move keyboard focus to its counterpart.

## Checking it

- Switch rapidly halfway through; everything must end in the right place.
- With `prefers-reduced-motion`, the final state appears at once.
- Content stays readable and usable before the animation ends.
- Measure smoothness with nothing else running, and compare with an earlier version on the same machine.
