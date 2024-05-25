import { Archetype, Power, PowerSet, Ruleset } from "../rules/ruleset.ts";

interface AvroSlot {
  power: string;
  enhancement: number;
  level: number;
  relativeLevel: number;
}

class Slot {
  power: Power;
  enhancement: number; // eventually an object from the ruleset
  level: number;
  relativeLevel: number;

  constructor(archetype: Archetype, { power, enhancement, level, relativeLevel }: AvroSlot) {
    this.power = archetype.powers.get(power) as Power;
    this.enhancement = enhancement;
    this.level = level;
    this.relativeLevel = relativeLevel;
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
      this.powersets = this.availablePowerSets.filter((powerset: PowerSet) => powersets.includes(powerset.name));
      // This maintains the power selection order from the build
      this.powers = powers.map((name: string) => this.archetype!.powers.get(name) as Power);
      this.slots = slots.map((data: AvroSlot) => new Slot(this.archetype!, data));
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
      return [...this.archetype.powersets.values()];
    } else {
      return [];
    }
  }

  public get availablePowers(): Array<Power> {
    return this.powersets
      .flatMap((powerset: PowerSet) => [...powerset.powers.values()])
      .filter((power: Power) => !this.powers.includes(power));
  }

  public powerCount(klass: any): number {
    return this.powers.filter((power: Power) => power instanceof klass).length;
  }

  public get powerTags(): Array<string> {
    // Include the powerset and power tags
    return [
      ...this.powersets.map((powerset: PowerSet) => powerset.tag),
      ...this.powers.map((power: Power) => power.tag),
    ];
  }

  public serialize(): AvroHero {
    return {
      name: this.name,
      archetype: this.archetype ? this.archetype.name : null,
      powersets: this.powersets.map((powerset: PowerSet) => powerset.name),
      powers: this.powers.map((power: Power) => power.name),
      slots: [],
    };
  }
}
