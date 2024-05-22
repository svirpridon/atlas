import { Hero } from "../hero.ts";

interface PowerType {
  name: string;
  display_name: string;
  icon: string;
  requires: string;
  auto_issue: boolean;
  available_level: number;
}

export class Power implements PowerType {
  name: string;
  display_name: string;
  icon: string;
  requires: string;
  auto_issue: boolean;
  available_level: number;

  constructor({ name, display_name, icon, requires, auto_issue, available_level }: PowerType) {
    this.name = name;
    this.display_name = display_name;
    this.icon = icon;
    this.requires = requires;
    this.auto_issue = auto_issue;
    this.available_level = available_level;
  }
}

interface PowerSetType {
  name: string;
  display_name: string;
  powers: Map<string, Power>;
}

export class PowerSet implements PowerSetType {
  name: string;
  display_name: string;
  powers: Map<string, Power>;

  constructor({ name, display_name, powers }: PowerSetType) {
    this.name = name;
    this.display_name = display_name;
    this.powers = powers;
  }

  public get maxSelected(): number {
    return 1;
  }
}

export class PrimaryPowerSet extends PowerSet {
  // Override the "is this available to this pick" method
  // to allow primarypowerset powers (only) on slot 1
}

export class SecondaryPowerSet extends PowerSet {
  // Override the "is this available to this pick" method
  // to allow secondarypowerset powers (only) on slot 2
}

export class EpicPowerSet extends PowerSet {}

export class PoolPowerSet extends PowerSet {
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

  public get powersets(): PowerSet[] {
    return [...this.primaries.values(), ...this.secondaries.values(), ...this.epics.values(), ...this.pools.values()];
  }
}

interface RulesetType {
  revision: string;
  archetypes: Map<string, Archetype>;
}

export class Ruleset implements RulesetType {
  revision: string;
  archetypes: Map<string, Archetype>;

  constructor({ revision, archetypes }: RulesetType) {
    this.revision = revision;
    this.archetypes = archetypes;
  }

  public forHero({ archetype, powersets }: Hero) {
    const at = archetype ? this.archetypes.get(archetype) || null : null;
    const all_sets: PowerSet[] = at ? [...at.powersets] : [];
    const sets_selected = all_sets.filter((el) => powersets.includes(el.name));
    // FIXME:
    // const sets_available = all_sets.filter((el) => sets_selected.includes(el) || !el.conflicts(sets_selected));
    const sets_available = all_sets;
    const powers = sets_selected ? sets_selected.flatMap((el) => [...el.powers.values()]) : [];
    const powers_selected: Power[] = [];

    return {
      archetypes: [...this.archetypes.values()],
      archetype_selected: at,
      powersets: sets_available,
      powersets_selected: sets_selected,
      powers: powers,
      powers_selected: powers_selected,
    };
  }
}
