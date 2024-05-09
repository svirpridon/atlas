import fs from "fs";

function copy(src: object, dst: object) {
  Object.keys(src).forEach((key) => key in dst ? (dst[key] = src[key]) : null);
}

function load(path: string) {
  return JSON.parse(fs.readFileSync(`city_of_data/${path}`));
}

function load_powersets(category: string): PowerSet[] {
  const { powerset_names } = load(`powers/${category}/index.json`);
  // TODO: Filter out fitness and utility_belt
  const sets = powerset_names.flatMap(
    (name: string) => (new PowerSet(category, name.split(".").slice(-1)))
  );
  return sets;
}

// TODO load inherents -- they need to class filter just like powersets so Tanks get Gauntlet
// probably an inclusion not exclusion list for them

class Power {
  name: string;  // TODO: need to replace any `:` or `-` with `_` for these to be valid avro enums
  full_name: string;  // Same replacement strategy needed?
  display_name: string;
  display_help: string;
  display_short_help: string;
  available_level: number;

  auto_issue: boolean;  // This power is auto-granted is the parent power is owned

  icon: string;
  type: string;  // should be an enum
  attack_types: string[];
  requires: string; // needs delayed loading and linking to the other power
  accuracy: number;

  // These should probably be subtypes loaded from the data depending what the effect_area is?
  effect_area: string;  // should be enum
  max_targets_hit: number;
  radius: number;
  arc: number;
  range: number;
  range_secondary: number;

  activation_time: number;
  recharge_time: number;
  endurance_cost: number;

  // Chain power support
  // chain_delay: number;
  // chain_effect_expr: string;
  // chain_forks: ???[];
  // chain_into_power_name: string?;
  // chain_into_optional: bool;

  // target_type: string;

  boosts_allowed: string[];  // Regular SO/IOs
  allowed_boostset_cats: string[];  // IO Set Categories
  max_boosts: number;  // How many slots the power will take

  // Need to process
  // effects: object[];  // What happens when it runs -- will I be able to reliably identify the main pve component?

  public constructor(path: string, name: string) {
    const data = load(`${path}/${name}.json`);
    copy(data, this);
  }
}

class PowerSet {
  name: string;
  display_name: string;
  display_help: string;
  icon: string;
  powers: Power[];

  public constructor(category: string, name: string) {
    const path = `powers/${category}/${name}`;
    const data = load(`${path}/index.json`);
    copy(data, this);
    this.powers = this.load_powers(path, data.power_names);
  }

  private load_powers(path: string, powers: string[]): Power[] {
    return powers.flatMap(
      (name: string) => (new Power(path, name.toLowerCase().split(".").slice(-1)))
    );
  }

  public valid_for(fragment: string): bool {
    return this.powers.some(
      (element: Power) => ((element.requires.length === 0) || element.requires.includes(fragment))
    );
  }
}

class Archetype {
  name: string;
  display_name: string;
  icon: string;
  display_help: string;
  primaries: PowerSet[];
  secondaries: PowerSet[];
  pools: PowerSet[];
  epics: PowerSet[];

  public constructor(name: string, pools: PowerSet[], epics: PowerSet[]) {
    const data = load(`archetypes/${name}.json`);
    copy(data, this);
    this.primaries = load_powersets(data.primary_category.toLowerCase());
    this.secondaries = load_powersets(data.secondary_category.toLowerCase());
    this.pools = pools;
    const requirement = `$archetype == @Class_${this.display_name}`;
    this.epics = epics.filter((element: PowerSet) => (element.valid_for(requirement)));
  }
}

class City {
  revision: string;
  archetypes: Archetype[];

  public constructor() {
    const { revision, player_archetypes } = load("archetypes/index.json");
    const pools = load_powersets("pool");
    const epics = load_powersets("epic");
    this.revision = revision;
    this.archetypes = player_archetypes.flatMap(
      (archetype: string) => (new Archetype(archetype, pools, epics))
    );
  }
}

export function reprocess(): void {
  const city = new City();
  console.log(city);
  fs.writeFileSync("src/data.json", JSON.stringify(city));
}
