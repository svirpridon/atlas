# To do

Things we've decided to come back to.

## Accuracy against a chosen target

The enhancement picker shows accuracy as a multiplier (100% base, 148% enhanced). That isn't
the number that matters: what matters is the chance to hit the enemies the player fights.

- Show hit chance against a target level, defaulting to a +4 enemy.
- Add a config panel where the user sets the target (level, and maybe its defense).
- Needs the game's level-difference (purple patch) to-hit and accuracy rules and the to-hit
  floor and ceiling.

## Character level

The picker's numbers assume a level 50 character, and archetype damage tables are stored only
at level 50.

## Set bonus values

- Max HP bonuses rank by the percentage in their help text (scale / 10), not by computing the
  archetype's HP table.
- The game only counts each bonus five times (the rule of five). Ranking sets ignores that.
