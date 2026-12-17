import { Enhancement, Power, kindOf } from "../rules";
import { checkSlotRequires } from "../rules/requires.ts";
import { enhancementName } from "../avro/index.ts";
import { favorites } from "../data/favorites.ts";
import { type Hero, bySlotOrder } from "./index.ts";
import { MAX_SLOTS, enhancementProblem } from "./validation.ts";

// Slotting suggestions for a power: what people most often give it (or powers like it), from
// real builds (see scripts/favorites.ts), keeping only what this build could slot.

const SHOWN = 4;

export interface Suggestion {
  pieces: Array<Enhancement>;
  // The share of the power's (or its kind's) slotted copies that use this slotting.
  share: number;
  // Whether it's from this power's own builds, or from powers like it.
  fromKind: boolean;
  // Whether it's what the power has slotted now.
  slotted: boolean;
}

export function suggestSlotting(hero: Hero, power: Power): Array<Suggestion> {
  const own = favorites[`power:${power.full_name}`];
  const kind = favorites[`kind:${kindOf(power)}`];
  // Slots the power could have: its own and those no other power uses.
  const usedElsewhere = [...hero.powers, ...hero.inherents]
    .filter((other) => other !== power)
    .reduce((sum, other) => sum + Math.max(0, hero.slotsFor(other).length - 1), 0);
  const granted = hero.rules.slot_levels.filter((level) => level <= hero.level).length;
  const room = Math.min(MAX_SLOTS, 1 + Math.max(0, granted - usedElsewhere));
  // What's slotted in the rest of the build, for unique pieces.
  const elsewhere = new Set(
    hero.slots.filter((slot) => slot.power !== power).map((slot) => slot.enhancement!.name.toLowerCase()),
  );
  const current = hero
    .slotsFor(power)
    .map((slot) => slot.enhancement!.name)
    .sort()
    .join(",");

  const seen = new Set<string>();
  const result: Array<Suggestion> = [];
  for (const [source, fromKind] of [
    [own, false],
    [kind, true],
  ] as const) {
    for (const [n, ids] of source?.recipes ?? []) {
      const pieces = ids
        .map((id) => hero.rules.boosts.get(hero.rules.pieceAt(enhancementName(id), hero.level)))
        .filter((piece) => !!piece);
      const key = pieces
        .map((piece) => piece.name)
        .sort()
        .join(",");
      if (pieces.length !== ids.length || pieces.length > room || seen.has(key)) {
        continue;
      }
      seen.add(key);
      if (pieces.every((piece) => canSlot(hero, power, piece, elsewhere))) {
        const ordered = bySlotOrder(hero.rules, pieces, (piece) => piece);
        result.push({ pieces: ordered, share: n / source!.total, fromKind, slotted: key === current });
      }
    }
  }
  // Two slottings that differ only in which pieces of the same sets they use read the same:
  // keep the more common. Most used first.
  const shape = (suggestion: Suggestion) =>
    suggestion.pieces
      .map((piece) => hero.rules.setOf.get(piece.name)?.name ?? piece.name)
      .sort()
      .join(",");
  const shapes = new Set<string>();
  return result
    .filter((suggestion) => !shapes.has(shape(suggestion)) && !!shapes.add(shape(suggestion)))
    .sort((a, b) => b.share - a.share)
    .slice(0, SHOWN);
}

// Whether a piece could go in the power in this build: a type or set it takes, and its slot
// rules met (a unique not already slotted elsewhere, its archetype, level 50 for superiors).
function canSlot(hero: Hero, power: Power, piece: Enhancement, elsewhere: Set<string>): boolean {
  if (enhancementProblem(hero.rules, power, piece)) {
    return false;
  }
  if (!piece.slot_requires) {
    return true;
  }
  const failures = checkSlotRequires(piece.slot_requires, {
    archetype: hero.archetype?.name ?? "",
    level: hero.level,
    slotted: (name) => (elsewhere.has(name) ? 1 : 0),
  });
  return failures.length === 0;
}
