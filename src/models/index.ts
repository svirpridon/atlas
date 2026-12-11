import { Archetype, Enhancement, Power, PowerSet, PrimaryPowerSet, SecondaryPowerSet, Ruleset } from "../rules";
import { isAvailableForHero } from "../rules/requires.ts";
import { powerSymbol } from "../avro/power.ts";
import { enhancementId, enhancementName } from "../avro/index.ts";

export interface AvroSlot {
  power: string;
  enhancement: number;
  level: number;
  relativeLevel: number;
}

export class Slot {
  power: Power;
  enhancement: Enhancement | null;
  level: number;
  relativeLevel: number;

  constructor(rules: Ruleset, powers: Map<string, Power>, { power, enhancement, level, relativeLevel }: AvroSlot) {
    this.power = powers.get(power) as Power;
    this.enhancement = rules.boosts.get(enhancementName(enhancement)) ?? null;
    this.level = level;
    this.relativeLevel = relativeLevel;
  }

  public serialize(): AvroSlot {
    return {
      power: powerSymbol(this.power.name),
      enhancement: this.enhancement ? enhancementId(this.enhancement.name) : 0,
      level: this.level,
      relativeLevel: this.relativeLevel,
    };
  }
}

// This should be from the serde.
export interface AvroHero {
  name: string;
  archetype: null | string;
  powersets: Array<string>;
  powers: Array<string>;
  slots: Array<AvroSlot>;
}

export class Hero {
  readonly rules: Ruleset;
  readonly name: string;
  readonly archetype: null | Archetype;
  readonly powersets: Array<PowerSet>;
  readonly powers: Array<Power>;
  readonly slots: Array<Slot>;
  [key: string]: any;

  constructor(rules: Ruleset, { name, archetype, powersets, powers, slots }: AvroHero) {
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
      // Powers the current data doesn't have (removed from the game) are dropped.
      this.powers = powers.map((name: string) => availablePowers.get(name)).filter((power) => power !== undefined);
      const selectedPowers = new Map<string, Power>(
        this.powers.map((power: Power) => [powerSymbol(power.name), power]),
      );
      this.slots = slots
        .filter((data: AvroSlot) => selectedPowers.has(data.power))
        .map((data: AvroSlot) => new Slot(rules, selectedPowers, data))
        // Slots from before enhancements were stored, or for enhancements the data dropped.
        .filter((slot: Slot) => slot.enhancement !== null);
    } else {
      this.powersets = [];
      this.powers = [];
      this.slots = [];
    }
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
          return !this.powers.includes(power) && isAvailable(power);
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
      powers: this.powers.map((power: Power) => powerSymbol(power.name)),
      slots: this.slots.map((slot: Slot) => slot.serialize()),
    };
  }

  public slotsFor(power: Power): Array<Slot> {
    return this.slots.filter((slot: Slot) => slot.power === power);
  }

  public get tags(): Array<string> {
    return [
      ...this.powersets.map((powerset: PowerSet) => powerset.tag),
      ...this.powers.map((power: Power) => power.tag),
    ];
  }
}
