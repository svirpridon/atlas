import { Hero } from "../hero.ts";

interface PowerType {
  name: string;
  full_name: string;
  display_name: string;
  icon: string;
  requires: string;
  auto_issue: boolean;
  available_level: number;
}

export class Power implements PowerType {
  name: string;
  full_name: string;
  display_name: string;
  icon: string;
  requires: string;
  auto_issue: boolean;
  available_level: number;

  constructor({ name, full_name, display_name, icon, requires, auto_issue, available_level }: PowerType) {
    this.name = name;
    this.full_name = full_name;
    this.display_name = display_name;
    this.icon = icon;
    this.requires = requires;
    this.auto_issue = auto_issue;
    this.available_level = available_level;
  }

  public availableAt(level: number): boolean {
    return !this.auto_issue && this.available_level <= level;
  }

  public tag_match(tag: string): boolean {
    return this.requires.includes(tag);
  }
}

interface PowerSetType {
  name: string;
  full_name: string;
  display_name: string;
  powers: Map<string, Power>;
}

export class PowerSet implements PowerSetType {
  name: string;
  full_name: string;
  display_name: string;
  powers: Map<string, Power>;

  constructor({ name, full_name, display_name, powers }: PowerSetType) {
    this.name = name;
    this.full_name = full_name;
    this.display_name = display_name;
    this.powers = powers;
  }

  public get category(): string {
    throw Error("Not Implemented");
  }

  public get maxSelected(): number {
    return 1;
  }

  public compatible(picks: Array<PowerSet>): boolean {
    // If this is in the picks, it is obviously compatible
    if (picks.includes(this)) {
      return true;
    }

    // Is this category (eg, Primary) out of picks?
    const category = picks.filter((ps) => ps.category == this.category);
    if (category.length >= this.maxSelected) {
      return false;
    }

    // If not, do any powers in a chosen set conflict with another set?
    return !picks
      .flatMap((ps) => [...ps.powers.values()])
      .some(
        // A bit gross, this doesn't look for a negative because
        // shield has requires `!(a || b || c)` so we'd need to
        // actually evaluate the expression.
        (power) => power.tag_match(this.full_name),
      );
  }
}

export class PrimaryPowerSet extends PowerSet {
  public get category(): string {
    return "Primary";
  }
  // Override the "is this available to this pick" method
  // to allow primarypowerset powers (only) on slot 1
}

export class SecondaryPowerSet extends PowerSet {
  public get category(): string {
    return "Secondary";
  }
  // Override the "is this available to this pick" method
  // to allow secondarypowerset powers (only) on slot 2
}

export class EpicPowerSet extends PowerSet {
  public get category(): string {
    return "Epic";
  }
}

export class PoolPowerSet extends PowerSet {
  public get category(): string {
    return "Pool";
  }

  public get maxSelected(): number {
    return 4;
  }
}

interface ArchetectType {
  name: string;
  display_name: string;
  icon: string;
  primaries: Map<string, PrimaryPowerSet>;
  secondaries: Map<string, SecondaryPowerSet>;
  epics: Map<string, EpicPowerSet>;
  pools: Map<string, PoolPowerSet>;
}

export class Archetype implements ArchetectType {
  name: string;
  display_name: string;
  icon: string;
  primaries: Map<string, PrimaryPowerSet>;
  secondaries: Map<string, SecondaryPowerSet>;
  epics: Map<string, EpicPowerSet>;
  pools: Map<string, PoolPowerSet>;

  constructor({ name, display_name, icon, primaries, secondaries, epics, pools }: ArchetectType) {
    this.name = name;
    this.display_name = display_name;
    this.icon = icon;
    this.primaries = primaries;
    this.secondaries = secondaries;
    this.epics = epics;
    this.pools = pools;
  }

  public get powersets(): Array<PowerSet> {
    return [...this.primaries.values(), ...this.secondaries.values(), ...this.epics.values(), ...this.pools.values()];
  }

  public forHero({ powersets, powers }: Hero) {
    const all_sets: Array<PowerSet> = this.powersets;
    const sets_selected = all_sets.filter((el) => powersets.includes(el.name));
    const sets_available = all_sets.filter((el) => el.compatible(sets_selected));
    const all_powers = sets_selected.flatMap((ps) => [...ps.powers.values()]);
    const powers_selected = powers.map((name) => all_powers.find((p) => p.name == name)) as Array<Power>;
    const powers_available = all_powers.filter((p) => !powers_selected.includes(p));

    return {
      archetype_selected: this,
      powersets: sets_available,
      powersets_selected: sets_selected,
      powers: powers_available,
      powers_selected: powers_selected,
    };
  }
}

interface RulesetType {
  revision: string;
  archetypes: Map<string, Archetype>;
  boosts: Map<string, PowerSet>;
}

export class Ruleset implements RulesetType {
  revision: string;
  archetypes: Map<string, Archetype>;
  boosts: Map<string, PowerSet>;

  constructor({ revision, archetypes, boosts }: RulesetType) {
    this.revision = revision;
    this.archetypes = archetypes;
    this.boosts = boosts;
  }

  public forHero({ archetype, ...data }: Hero) {
    const at = archetype ? this.archetypes.get(archetype) || null : null;

    return {
      archetypes: [...this.archetypes.values()],
      archetype_selected: null,
      powersets: [],
      powersets_selected: [],
      powers: [],
      powers_selected: [],
      ...at?.forHero({ archetype: archetype, ...data }),
    };
  }
}
