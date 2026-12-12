import { BoostSet, Power, SetBonus } from "../rules";
import type { Hero, Slot } from "./index.ts";

// The same set bonus counts at most this many times (the rule of five).
export const RULE_OF_FIVE = 5;

// One set bonus a build gets: from a set's pieces in one power.
export interface BonusInstance {
  bonus: SetBonus;
  set: BoostSet;
  power: Power;
  // The set's pieces in that power, in the power's slot order.
  pieces: Array<Slot>;
  // For a unique piece's bonus (Luck of the Gambler's recharge), the piece that gives it.
  piece?: Slot;
  // Within the rule of five: false for the sixth and later copies.
  counted: boolean;
}

const crafted = (name: string) => name.replace(/^attuned_/, "crafted_");

// The build's powers in the order the rule of five counts them: picks, then inherents.
export function buildPowers(hero: Hero): Array<Power> {
  return [...hero.picks.filter((power) => power !== null), ...hero.inherents];
}

// Every set bonus the build's slotting earns, in build order.
export function setBonuses(hero: Hero): Array<BonusInstance> {
  const counts = new Map<string, number>();
  const result: Array<BonusInstance> = [];
  const add = (instance: Omit<BonusInstance, "counted">) => {
    const count = (counts.get(instance.bonus.id) ?? 0) + 1;
    counts.set(instance.bonus.id, count);
    result.push({ ...instance, counted: count <= RULE_OF_FIVE });
  };
  for (const power of buildPowers(hero)) {
    const bySet = new Map<BoostSet, Array<Slot>>();
    for (const slot of hero.slotsFor(power)) {
      const set = slot.enhancement && hero.rules.setOf.get(slot.enhancement.name);
      if (set) {
        bySet.set(set, [...(bySet.get(set) ?? []), slot]);
      }
    }
    for (const [set, pieces] of bySet) {
      for (const bonus of set.bonuses) {
        if (!bonus.id) {
          continue;
        }
        if (bonus.piece) {
          const piece = pieces.find((slot) => crafted(slot.enhancement!.name) === crafted(bonus.piece));
          if (piece) {
            add({ bonus, set, power, pieces, piece });
          }
        } else if (bonus.min_boosts <= pieces.length) {
          add({ bonus, set, power, pieces });
        }
      }
    }
  }
  return result;
}
