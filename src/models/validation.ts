import {
  BoostSet,
  EpicPowerSet,
  SetBonus,
  PoolPowerSet,
  Power,
  PowerSet,
  Ruleset,
  craftedName,
  hasFlag,
} from "../rules";
import { Enhancement } from "../rules/enhancements.ts";
import { SlotFailure, checkSlotRequires, describeRequires, isAvailableFor } from "../rules/requires.ts";
import type { Hero, Slot } from "./index.ts";
import { BonusInstance, RULE_OF_FIVE } from "./setbonuses.ts";

// Build validation: what in a build the game wouldn't allow. The builder lets people put
// anything anywhere and flags what's wrong rather than stopping them, so a build can be
// played with (too many slots, a power too early) and fixed up later.
export interface Validation {
  // Why each pick's power can't be there, by pick.
  picks: Map<number, Array<string>>;
  // Why a powerset can't be taken with the others.
  powersets: Map<PowerSet, Array<string>>;
  // Why each slot can't be there.
  slots: Map<Slot, Array<string>>;
  // Not wrong, but probably not what was meant: a set bonus past the rule of five that a
  // bigger bonus from the same pieces makes up for.
  slotWarnings: Map<Slot, Array<string>>;
  // Added slots (past each power's own) placed, and how many the character has by its level.
  addedSlots: { used: number; granted: number };
}

// The most slots a power can hold.
export const MAX_SLOTS = 6;
// Inherent powers are there from level 1.
const INHERENT_LEVEL = 1;

export function validateBuild(hero: Hero): Validation {
  const result: Validation = {
    picks: new Map(),
    powersets: new Map(),
    slots: new Map(),
    slotWarnings: new Map(),
    addedSlots: { used: 0, granted: 0 },
  };
  if (!hero.archetype) {
    return result;
  }
  const flag = <K>(map: Map<K, Array<string>>, key: K, problem: string) => {
    map.set(key, [...(map.get(key) ?? []), problem]);
  };
  const names = displayNames(hero);
  const archetype = hero.archetype.name;

  // Powersets that can't go together (Shield Defense with a weapon set): a set's level 1
  // powers carry the other sets they exclude. Only what blocks them whatever else of their own
  // set is taken counts: Wind Control's Clear Skies needs its Vortex and Vacuum, and an Ice
  // Armor power can't be had with its Hoarfrost.
  for (const set of hero.powersets) {
    const others = hero.powersets.filter((other) => other !== set).map((other) => other.tag);
    const alone = isAvailableFor(archetype, others, []);
    const withOwn = isAvailableFor(archetype, [...others, ...set._powers.map((power) => power.tag)], []);
    const blocked = set._powers.find((power) => power.available_level === 0 && !alone(power) && !withOwn(power));
    if (blocked) {
      flag(result.powersets, set, describeRequires(blocked.requires, names));
    }
  }

  // Picks: each power at a level it can be taken, with what it needs taken before it.
  const setOf = new Map(hero.powersets.flatMap((set) => set._powers.map((power) => [power, set] as [Power, PowerSet])));
  const pools: Array<PowerSet> = [];
  hero.picks.forEach((power, pick) => {
    if (!power) {
      return;
    }
    const level = hero.rules.power_levels[pick];
    if (power.auto_issue) {
      flag(result.picks, pick, `${power.display_name} is granted automatically, not picked`);
    } else if (pick === 0 && !hero.primary?._powers.includes(power)) {
      flag(result.picks, pick, `The first level 1 pick must be a ${hero.primary?.display_name ?? "primary"} power`);
    } else if (pick === 1 && !hero.secondary?._powers.includes(power)) {
      flag(
        result.picks,
        pick,
        `The second level 1 pick must be a ${hero.secondary?.display_name ?? "secondary"} power`,
      );
    } else if (power.available_level >= level) {
      flag(result.picks, pick, `${power.display_name} isn't available until level ${power.available_level + 1}`);
    }

    // Pool powersets open up one at a time (levels 4, 6, 8, 10), the epic one at 35.
    const set = setOf.get(power);
    if (set instanceof PoolPowerSet) {
      if (!pools.includes(set)) {
        pools.push(set);
      }
      const opens = hero.rules.pool_levels[pools.indexOf(set)];
      if (opens === undefined) {
        flag(result.picks, pick, `Only ${hero.rules.pool_levels.length} pool powersets can be taken`);
      } else if (level < opens) {
        const nth = ["first", "second", "third", "fourth"][pools.indexOf(set)];
        flag(result.picks, pick, `A ${nth} pool powerset (${set.display_name}) can't be taken until level ${opens}`);
      }
    } else if (set instanceof EpicPowerSet && level < hero.rules.epic_level) {
      flag(result.picks, pick, `Epic powersets can't be taken until level ${hero.rules.epic_level}`);
    }

    // Requirements count only the powers taken before this one.
    const before = hero.picks.slice(0, pick).filter((taken) => taken !== null);
    const tags = [...hero.powersets.map((taken) => taken.tag), ...before.map((taken) => taken.tag)];
    if (power.requires && !isAvailableFor(archetype, tags, before)(power)) {
      flag(result.picks, pick, describeRequires(power.requires, names));
    }
  });

  // Slots: each power has one slot of its own, and takes added slots from the ones the
  // character gets as it levels (67 by 50), but only ones granted after it was taken.
  const powers: Array<[Power, number]> = [
    ...hero.picks.flatMap((power, pick) => (power ? [[power, hero.rules.power_levels[pick]] as [Power, number]] : [])),
    ...hero.inherents.map((power) => [power, INHERENT_LEVEL] as [Power, number]),
  ];
  const added: Array<{ slot: Slot; power: Power; level: number }> = [];
  for (const [power, level] of powers) {
    const slots = hero.slotsFor(power);
    slots.slice(MAX_SLOTS).forEach((slot) => flag(result.slots, slot, `A power holds at most ${MAX_SLOTS} slots`));
    added.push(...slots.slice(1, MAX_SLOTS).map((slot) => ({ slot, power, level })));
    for (const slot of slots) {
      const problem = slot.enhancement && enhancementProblem(hero.rules, power, slot.enhancement);
      if (problem) {
        flag(result.slots, slot, problem);
      }
    }
  }
  // Hand out granted slots to the powers taken latest first, each the earliest grant it can
  // use: that fits the most slots. Whatever's left over has no slot to come from.
  const grants = hero.rules.slot_levels.filter((level) => level <= hero.level);
  const used = grants.map(() => false);
  result.addedSlots = { used: added.length, granted: grants.length };
  added.sort((a, b) => b.level - a.level);
  // An empty pick makes the character that level (see Hero.level), with only the slots
  // granted by then: say so, or "too many slots" is a puzzle.
  const empty = hero.picks.indexOf(null);
  const capped =
    empty >= 0
      ? ` (the character counts as level ${hero.level}: the level ${hero.rules.power_levels[empty]} pick is empty)`
      : "";
  for (const { slot, power, level } of added) {
    const grant = grants.findIndex((granted, i) => !used[i] && granted >= level);
    if (grant >= 0) {
      used[grant] = true;
    } else if (grants.every((granted) => granted >= level)) {
      flag(result.slots, slot, `Too many slots: all ${grants.length} added slots are used${capped}`);
    } else if (grants.some((granted) => granted >= level)) {
      flag(
        result.slots,
        slot,
        `Too many slots: every slot granted from level ${level} (when ${power.display_name} is taken) on is used${capped}`,
      );
    } else {
      flag(result.slots, slot, `Too many slots: no slots are granted from level ${level} on${capped}`);
    }
  }

  // Set pieces: each piece only once per power. Unique pieces (ATOs, the stealth and
  // +defense uniques, ...) only once in the whole build, and their other rules (archetype,
  // level 50 for superiors): the game's own slot requirements say which.
  const slotted = new Map<string, Power>();
  for (const [power] of powers) {
    const seen = new Set<string>();
    for (const slot of hero.slotsFor(power)) {
      const enhancement = slot.enhancement;
      if (!enhancement) {
        continue;
      }
      const name = craftedName(enhancement.name);
      if (hero.rules.setOf.has(name)) {
        if (seen.has(name)) {
          flag(result.slots, slot, `${enhancement.display_name} is already slotted in ${power.display_name}`);
        }
        seen.add(name);
      }
      if (enhancement.slot_requires) {
        const failures = checkSlotRequires(enhancement.slot_requires, {
          archetype,
          level: hero.level,
          slotted: (piece) => (slotted.has(piece) ? 1 : 0),
        });
        for (const failure of failures) {
          for (const problem of slotProblems(hero, enhancement, power, failure, slotted, capped)) {
            flag(result.slots, slot, problem);
          }
        }
      }
      if (!slotted.has(enhancement.name)) {
        slotted.set(enhancement.name, power);
      }
    }
  }
  ruleOfFive(hero, result, flag);
  return result;
}

// The rule of five: the same set bonus counts at most five times, in build order. A piece
// whose bonus is past that does nothing for the set: an error. A smaller bonus past it, under
// a bigger one from the same pieces that still counts, only a warning.
function ruleOfFive(
  hero: Hero,
  result: Validation,
  flag: <K>(map: Map<K, Array<string>>, key: K, problem: string) => void,
) {
  const past = (bonus: SetBonus) =>
    `Rule of five: “${bonus.text.replace(/\.$/, "")}” already counts ${RULE_OF_FIVE} times`;
  // Each set in each power: its bonuses, counted or not.
  const groups = new Map<Power, Map<BoostSet, Array<BonusInstance>>>();
  for (const instance of hero.setBonuses) {
    if (instance.piece) {
      // A unique piece slotted twice is already said where uniques are checked.
      if (instance.uncounted === "five") {
        flag(result.slots, instance.piece, past(instance.bonus));
      }
      continue;
    }
    const sets = groups.get(instance.power) ?? new Map<BoostSet, Array<BonusInstance>>();
    groups.set(instance.power, sets);
    sets.set(instance.set, [...(sets.get(instance.set) ?? []), instance]);
  }
  for (const sets of groups.values()) {
    for (const [set, instances] of sets) {
      // Pieces past the biggest bonus that still counts add no set bonus: an error. Bonuses
      // past the rule under it are made up for by it: a warning.
      const top = Math.max(0, ...instances.filter((each) => each.counted).map((each) => each.bonus.min_boosts));
      for (const { bonus, pieces, counted } of instances) {
        if (counted) {
          continue;
        }
        const tier = bonus.min_boosts;
        if (tier > top) {
          flag(
            result.slots,
            pieces[tier - 1],
            `${past(bonus)}, so piece ${tier} of ${set.display_name} adds no set bonus`,
          );
        } else {
          flag(result.slotWarnings, pieces[tier - 1], `${past(bonus)} (the ${tier}-piece ${set.display_name} bonus)`);
        }
      }
    }
  }
}

// A missed slot requirement in words.
function slotProblems(
  hero: Hero,
  enhancement: Enhancement,
  power: Power,
  failure: SlotFailure,
  slotted: Map<string, Power>,
  capped: string,
): Array<string> {
  switch (failure.kind) {
    case "unique": {
      return failure.pieces.flatMap((piece) => {
        const where = slotted.get(piece)!;
        if (piece === enhancement.name) {
          // A set piece twice in one power is already said.
          return where === power && hero.rules.setOf.has(craftedName(piece))
            ? []
            : [`${enhancement.display_name} is unique, and is already slotted in ${where.display_name}`];
        }
        const other = hero.rules.boosts.get(piece)?.display_name ?? piece;
        return [`${enhancement.display_name} is unique: ${other} is already slotted in ${where.display_name}`];
      });
    }
    case "archetype": {
      const names = failure.archetypes.map((name) => `${hero.rules.archetypes.get(name)?.display_name ?? name}s`);
      return [`Only ${names.join(" or ")} can slot ${enhancement.display_name}`];
    }
    case "level":
      return [`${enhancement.display_name} needs a level ${failure.level} character${capped}`];
    case "other":
      return [`${enhancement.display_name} can't be slotted (${failure.expression})`];
  }
}

// Why an enhancement can't go in a power: a set piece the power doesn't take sets of, or a
// basic IO for something the power doesn't do.
export function enhancementProblem(rules: Ruleset, power: Power, enhancement: Enhancement): string | null {
  const set: BoostSet | undefined = rules.setOf.get(enhancement.name);
  if (set) {
    return hasFlag(power.allowed_boostset_cats, set.category)
      ? null
      : `${power.display_name} doesn't take ${set.categoryName.replace(/ Sets$/, "")} sets`;
  }
  if (enhancement.isBasicIO && !hasFlag(power.boosts_allowed, enhancement.boosts_allowed)) {
    return `${power.display_name} doesn't take ${enhancement.shortName} enhancements`;
  }
  return null;
}

// Game names (lowercased) to display names for the archetype's sets and powers, for
// explaining requirements.
function displayNames(hero: Hero): Map<string, string> {
  const names = new Map<string, string>();
  for (const set of hero.archetype?.powersets.values() ?? []) {
    names.set(set.tag.toLowerCase(), set.display_name);
    for (const power of set._powers) {
      names.set(power.full_name.toLowerCase(), power.display_name);
    }
  }
  return names;
}
