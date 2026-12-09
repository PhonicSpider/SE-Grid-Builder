# Backup conveyor lines: design

**Why:** players want to see that a block can be reached more than one way, not only the direct line.

## What the player gets

- The lines drawn today stay exactly as they are.
- Every other tube that could also carry the item is drawn thinner and faded, in the same color.
- A "Show backup lines" box in the top bar turns them off. It starts on and is remembered.
- The Inspect tool shows backups for the clicked block too.
- Dashes keep their meaning (only small items get that far).

## Approaches

1. **Faded backup lines (picked).** Shows where the other routes run.
2. Faded lines plus a mark on blocks one destroyed conveyor would cut off. More work and a busier picture; may come later.

## What counts as a backup

A connection that lies on some route, without visiting a block twice, from a supply to another supply or a user, and is not already a direct line. So a dead end, or a loop hanging off the line by one block, is not drawn.

Found by treating the ship's blocks as a network and taking its "biconnected component": the connections that sit on a loop with an imaginary link from the users back to the supplies.

## Limits

- A sorter is counted only if it can be passed in its own direction. With very tangled sorter loops the check can miss a backup; it errs toward showing fewer.
- Nothing is simulated as destroyed.
