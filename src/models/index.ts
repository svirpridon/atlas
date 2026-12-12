import {
  Archetype,
  Enhancement,
  Power,
  PowerSet,
  PowerType,
  PrimaryPowerSet,
  SecondaryPowerSet,
  Ruleset,
} from "../rules";
import { isAvailableForHero } from "../rules/requires.ts";
import { EMPTY_PICK, powerSymbol } from "../avro/power.ts";
import { enhancementId, enhancementName } from "../avro/index.ts";
import { Validation, validateBuild } from "./validation.ts";
import { BonusInstance, setBonuses } from "./setbonuses.ts";

import type { Build as AvroHero, BuildSlot as AvroSlot } from "../avro/index.ts";
export type { AvroHero, AvroSlot };

// The level a piece is taken to be, since builds don't store levels: a set piece at the top
// of its set's range, capped at the character's level; anything else (attuned and archetype
// pieces, basic IOs, specials) at the character's level.
function pieceLevel(rules: Ruleset, enhancement: Enhancement, characterLevel: number): number {
  const set = rules.setOf.get(enhancement.name);
  if (enhancement.attuned || !set || set.scales) {
    return characterLevel;
  }
  return Math.min(set.max_level, characterLevel);
}

// Boosted pieces count as fully boosted: +5 for IOs, +3 for Hamidon-style specials
// (whose level 53 versions are treated as boosted level 50 ones).
const SPECIALS = /^(hamidon|hydra|titan|dsync|synthetic)_/;

export function maxBoost(enhancement: Enhancement): number {
  return enhancement.boostable ? 5 : SPECIALS.test(enhancement.name) ? 3 : 0;
}

export class Slot {
  power: Power;
  enhancement: Enhancement | null;
  boosted: boolean;
  // The piece's level, not counting boosts.
  level: number;

  constructor(
    rules: Ruleset,
    powers: Map<string, Power>,
    { power, enhancement, boosted }: AvroSlot,
    characterLevel: number,
  ) {
    this.power = powers.get(power) as Power;
    // Archetype and winter pieces are whichever version fits the character's level.
    this.enhancement = rules.boosts.get(rules.pieceAt(enhancementName(enhancement), characterLevel)) ?? null;
    this.boosted = boosted && !!this.enhancement && maxBoost(this.enhancement) > 0;
    this.level = this.enhancement ? pieceLevel(rules, this.enhancement, characterLevel) : characterLevel;
  }

  // Levels added by boosting: 0, 3 or 5.
  public get boost(): number {
    return this.boosted && this.enhancement ? maxBoost(this.enhancement) : 0;
  }

  // "50" or "50+5".
  public get levelLabel(): string {
    return this.boost ? `${this.level}+${this.boost}` : `${this.level}`;
  }

  public serialize(): AvroSlot {
    return {
      power: powerSymbol(this.power.name),
      enhancement: this.enhancement ? enhancementId(this.enhancement.name) : 0,
      boosted: this.boosted,
    };
  }
}

export class Hero {
  readonly rules: Ruleset;
  readonly name: string;
  readonly archetype: null | Archetype;
  readonly powersets: Array<PowerSet>;
  // One entry per power pick, at the levels in rules.power_levels; null is an empty pick.
  readonly picks: Array<Power | null>;
  // The picked powers, in pick order.
  readonly powers: Array<Power>;
  // Slottable powers the character has without picking them (Fitness, Sprint, Brawl).
  readonly inherents: Array<Power>;
  readonly slots: Array<Slot>;
  [key: string]: any;

  // Toggles turned the other way from their default (see isOn).
  readonly toggled: Set<Power>;

  constructor(rules: Ruleset, { name, archetype, powersets, powers, slots, toggled = [] }: AvroHero) {
    this.rules = rules;
    this.name = name;
    if (typeof archetype === "string") {
      this.archetype = rules.archetypes.get(archetype) as Archetype;
    } else {
      this.archetype = null;
    }
    if (this.archetype instanceof Archetype) {
      // This sorts the selected powersets as pri->sec->epic->pool
      this.powersets = [...this.archetype.powersets.values()].filter((powerset: PowerSet) =>
        powersets.includes(powerset.name),
      );
      // This maintains the power selection order from the build
      const allPowers = this.powersets.flatMap((powerset: PowerSet) => [...powerset.powers.values()]);
      const availablePowers = new Map<string, Power>(allPowers.map((power: Power) => [powerSymbol(power.name), power]));
      // A build lists its picks in level order. Powers the current data doesn't have
      // (removed from the game) leave their pick empty; picks past the last level are dropped.
      // Granted powers someone managed to pick in an older version of the builder are dropped too.
      const picks = rules.power_levels.map((_, i) => {
        const power = availablePowers.get(powers[i] ?? EMPTY_PICK);
        return power && !power.auto_issue ? power : null;
      });
      this.picks = picks;
      this.powers = picks.filter((power) => power !== null);
      // A level 1 pick with only one possible power (usually the secondary's first power)
      // takes it without asking.
      for (const pick of [0, 1]) {
        const choices = picks[pick] === null ? this.choicesFor(pick) : [];
        if (choices.length === 1) {
          picks[pick] = choices[0];
          this.powers = picks.filter((power) => power !== null);
        }
      }
      this.inherents = rules.inherents._powers;
      const selectedPowers = new Map<string, Power>(
        [...this.powers, ...this.inherents].map((power: Power) => [powerSymbol(power.name), power]),
      );
      const level = this.level;
      this.slots = slots
        .filter((data: AvroSlot) => selectedPowers.has(data.power))
        .map((data: AvroSlot) => new Slot(rules, selectedPowers, data, level))
        // Slots from before enhancements were stored, or for enhancements the data dropped.
        .filter((slot: Slot) => slot.enhancement !== null);
      this.toggled = new Set(
        toggled.flatMap((symbol) => {
          const power = selectedPowers.get(symbol);
          return power?.type === PowerType.Toggle ? [power] : [];
        }),
      );
    } else {
      this.toggled = new Set();
      this.powersets = [];
      this.picks = rules.power_levels.map(() => null);
      this.powers = [];
      this.inherents = [];
      this.slots = [];
    }
  }

  // Every set bonus the slotting earns, with the rule of five applied, worked out once.
  private bonuses?: Array<BonusInstance>;
  public get setBonuses(): Array<BonusInstance> {
    this.bonuses ??= setBonuses(this);
    return this.bonuses;
  }

  // What in the build the game wouldn't allow (see validation.ts), worked out once.
  private checked?: Validation;
  public get validation(): Validation {
    this.checked ??= validateBuild(this);
    return this.checked;
  }

  // The character's level: 50, or with picks left empty, the level before the first of them,
  // so a build planned to level 30 is treated as a level 30 character.
  public get level(): number {
    const empty = this.picks.indexOf(null);
    return empty < 0 ? 50 : Math.max(1, this.rules.power_levels[empty] - 1);
  }

  public get availableArchetypes(): Array<Archetype> {
    return [...this.rules.archetypes.values()];
  }

  public get availablePowerSets(): Array<PowerSet> {
    if (this.archetype instanceof Archetype) {
      const isAvailable = isAvailableForHero(this);

      return [...this.archetype.powersets.values()].filter((powerset: PowerSet) => {
        // Anything we already picked qualifies
        if (this.powersets.includes(powerset)) {
          return true;
        }

        // Limit the number of picks withing a category
        const picked = this.powersets.filter((picked: PowerSet) => picked.category === powerset.category);
        if (picked.length >= powerset.maxSelected) {
          return false;
        }

        // Find the character creation powers of the powerset -- do any conflict with a selected set?
        const first = [...powerset.powers.values()].filter((power: Power) => power.availableAt(0));
        if (first.some((power: Power) => !isAvailable(power))) {
          return false;
        }

        return true;
      });
    } else {
      return [];
    }
  }

  public get availablePowers(): Array<Power> {
    if (this.archetype instanceof Archetype) {
      // Should this filter down to what powers can be picked based on what has been picked?
      // Or should it be left open and just handle it with validations to flag powers that
      // are not supported by the build?
      //
      // Probably it should be the latter, but for now this filters availability.
      const isAvailable = isAvailableForHero(this);
      return this.powersets
        .flatMap((powerset: PowerSet) => [...powerset.powers.values()])
        .filter((power: Power) => {
          return !this.powers.includes(power) && isAvailable(power) && this.firstFreePick(power) >= 0;
        });
    } else {
      return [];
    }
  }

  public get description(): string {
    let desc = this.name || "Anonymous";
    if (this.archetype instanceof Archetype) {
      const sets = [this.primary?.display_name, this.secondary?.display_name];
      desc += " (";
      if (sets) {
        desc += sets.join("/") + " ";
      }
      desc += `${this.archetype.display_name})`;
    }
    return desc;
  }

  public get primary(): null | PowerSet {
    return this.powersets.find((powerset: PowerSet) => powerset instanceof PrimaryPowerSet) || null;
  }

  public get secondary(): null | PowerSet {
    return this.powersets.find((powerset: PowerSet) => powerset instanceof SecondaryPowerSet) || null;
  }

  public serialize(): AvroHero {
    return {
      name: this.name,
      archetype: this.archetype ? this.archetype.name : null,
      powersets: this.powersets.map((powerset: PowerSet) => powerset.name),
      powers: this.pickNames(),
      slots: this.slots.map((slot: Slot) => slot.serialize()),
      toggled: [...this.toggled].map((power) => powerSymbol(power.name)),
    };
  }

  // Whether a power is running: auto powers always, toggles unless turned off (travel powers
  // and the like start off), clicks never (their effects are counted separately).
  public isOn(power: Power): boolean {
    if (power.type === PowerType.Auto) {
      return true;
    }
    if (power.type !== PowerType.Toggle) {
      return false;
    }
    return power.default_off === this.toggled.has(power);
  }

  // The toggles turned the other way from their default after switching one.
  public withToggled(power: Power): Array<string> {
    const toggled = new Set(this.toggled);
    if (!toggled.delete(power)) {
      toggled.add(power);
    }
    return [...toggled].map((each) => powerSymbol(each.name));
  }

  // Whether a power can be taken at a pick: not one the game grants on its own (Speed Phase
  // with Super Speed, Kheldian form attacks), not before the power's own level, and the two
  // level 1 picks are exactly one primary power and one secondary power.
  public canPick(power: Power, pick: number): boolean {
    if (power.auto_issue) {
      return false;
    }
    if (pick === 0 && !this.primary?._powers.includes(power)) {
      return false;
    }
    if (pick === 1 && !this.secondary?._powers.includes(power)) {
      return false;
    }
    return this.rules.power_levels[pick] > power.available_level;
  }

  // The powers that could fill a pick: from the picked powersets, not already taken,
  // with their requirements met, and allowed at that pick.
  public choicesFor(pick: number): Array<Power> {
    if (!(this.archetype instanceof Archetype)) {
      return [];
    }
    const isAvailable = isAvailableForHero(this);
    return this.powersets
      .flatMap((powerset: PowerSet) => [...powerset.powers.values()])
      .filter((power: Power) => !this.powers.includes(power) && isAvailable(power) && this.canPick(power, pick));
  }

  // The picks after dragging the power at `from` to `to`: the powers in between shift one pick
  // back toward `from`, stopping at the first empty pick, which takes the last of them. Null
  // if there's nothing to move or a power would land in a pick it can't go in.
  public movedPicks(from: number, to: number): Array<Power | null> | null {
    if (from === to || !this.picks[from]) {
      return null;
    }
    const picks = this.picks.with(from, null);
    const step = to < from ? 1 : -1;
    let carry: Power | null = this.picks[from];
    for (let i = to; carry; i += step) {
      [picks[i], carry] = [carry, picks[i]];
    }
    const valid = picks.every((power, i) => !power || power === this.picks[i] || this.canPick(power, i));
    return valid ? picks : null;
  }

  // The first empty pick a power can go in, or -1.
  public firstFreePick(power: Power): number {
    return this.picks.findIndex((picked, i) => picked === null && this.canPick(power, i));
  }

  // The picks as stored in a build: power symbols, with empty picks marked and trailing
  // empty picks left off.
  public pickNames(picks: Array<Power | null> = this.picks): Array<string> {
    const names = picks.map((power) => (power ? powerSymbol(power.name) : EMPTY_PICK));
    while (names.at(-1) === EMPTY_PICK) {
      names.pop();
    }
    return names;
  }

  // A power's slots, sorted: set pieces first, grouped by set (sets by name, pieces in the
  // set's order), then everything else (basic IOs, specials) by name.
  public slotsFor(power: Power): Array<Slot> {
    const key = (slot: Slot): [number, string, number] => {
      const name = slot.enhancement?.name ?? "";
      const set = this.rules.setOf.get(name);
      if (set) {
        return [0, set.display_name, set.pieceNames.indexOf(name.replace(/^attuned_/, "crafted_"))];
      }
      return [1, slot.enhancement?.display_name ?? "", 0];
    };
    return this.slots
      .filter((slot: Slot) => slot.power === power)
      .map((slot) => ({ slot, key: key(slot) }))
      .sort((a, b) => a.key[0] - b.key[0] || a.key[1].localeCompare(b.key[1]) || a.key[2] - b.key[2])
      .map(({ slot }) => slot);
  }

  public get tags(): Array<string> {
    return [
      ...this.powersets.map((powerset: PowerSet) => powerset.tag),
      ...this.powers.map((power: Power) => power.tag),
    ];
  }
}
