import {} from "./boosts.ts";
import { Power } from "./powers.ts";
import { Serde, load, save } from "./utils.ts";

interface Dict<T> {
  [key: string]: T
}

class PowerSet extends Serde {
  name: string;
  display_name: string;
  display_help: string;
  icon: string;
  requires: string;
  powers: Power[];

  constructor(data?: PowerSet) {
    super();
    if (data) {
      this.deserialize(data);
    }
  }

  public valid_for(tag: string): boolean {
    return this.powers.some((pwr: Power) => pwr.valid_for(tag));
  }

  static fromIntermediate(data: PowerSet): PowerSet {
    data.powers = data.powers.map(Power.fromIntermediate);
    return new PowerSet(data);
  }

  static fromCityOfData(category: string): PowerSet[] {
    // This method is weird because it loads a category of powersets
    // not an individual powerset.
    //
    // That category functionality should probably be a helper
    // function somewhere and this function should become pure
    // and just load a single powerset.
    const { powerset_names } = load(`powers/${category}/index.json`);
    const avoid = ["pool.fitness", "pool.utility_belt"];
    const sets = powerset_names.filter(
      function (str) { return !avoid.includes(str); }
    ).flatMap(
      (name: string) => {
        const path = `powers/${category}/${name.split(".").slice(-1)}`;
        const data = load(`${path}/index.json`);
        const powers = data.power_names.flatMap(
          (name: string) => Power.fromCityOfData(
            path, name.toLowerCase().split(".").slice(-1),
          )
        );
        return new PowerSet({ ...data, "powers": powers});
      }
    );
    return sets;
  }
}

const mergePowerSets = [
  { src: "Arachnos_Soldier", dst: "Bane_Spider_Soldier", anti: "Training_Gadgets.Crab_Spider_Training" },
  { src: "Arachnos_Soldier", dst: "Crab_Spider_Soldier", anti: "Training_Gadgets.Bane_Spider_Training" },
  { src: "Training_and_Gadgets", dst: "Bane_Spider_Training", anti: "Arachnos_Soldier.Crab_Spider_Soldier" },
  { src: "Training_and_Gadgets", dst: "Crab_Spider_Training", anti: "Arachnos_Soldier.Bane_Spider_Soldier" },
  { src: "Widow_Training", dst: "Fortunata_Training", anti: "Teamwork.Widow_Teamwork" },
  { src: "Widow_Training", dst: "Night_Widow_Training", anti: "Teamwork.Fortunata_Teamwork" },
  { src: "Teamwork", dst: "Fortunata_Teamwork", anti: "Widow_Training.Night_Widow_Training" },
  { src: "Teamwork", dst: "Widow_Teamwork", anti: "Widow_Training.Fortunata_Training" },
];

const removePowerSets = [ "Arachnos_Soldier", "Training_and_Gadgets", "Widow_Training", "Teamwork" ];

class Archetype extends Serde {
  public name: string;
  public display_name: string;
  public icon: string;
  public display_help: string;
  public primaries: PowerSet[];
  public secondaries: PowerSet[];
  public epics: PowerSet[];

  constructor(data?: Archetype) {
    super();
    if (data) {
      this.deserialize(data);
    }
  }

  static fromIntermediate(data: Archetype): Archetype {
    data.primaries = data.primaries.map(PowerSet.fromIntermediate);
    data.secondaries = data.secondaries.map(PowerSet.fromIntermediate);
    data.epics = data.epics.map(PowerSet.fromIntermediate);
    return new Archetype(data);
  }

  static mergePowers(sets: PowerSet[], src: string, dst: string, anti: string): void {
    const from = sets.find((ps: PowerSet) => ps.name == src);
    const to = sets.find((ps: PowerSet) => ps.name == dst);
    if (from && to) {
      to.powers = [...from.powers, ...to.powers].sort((l, r) => l.available_level - r.available_level)
      to.requires = anti;
    }
  }

  static fromCityOfData(name: string, epics: PowerSet[]): Archetype {
    const data = load(`archetypes/${name}.json`)
    data.primaries = PowerSet.fromCityOfData(data.primary_category.toLowerCase());
    data.secondaries = PowerSet.fromCityOfData(data.secondary_category.toLowerCase());
    // Process spiders and widows to merge their 1-24 and 24+ powersets.
    for (const {src, dst, anti} of mergePowerSets) {
      Archetype.mergePowers(data.primaries, src, dst, anti);
      Archetype.mergePowers(data.secondaries, src, dst, anti);
    }
    for (const remove of removePowerSets) {
      data.primaries = data.primaries.filter((ps: PowerSet) => ps.name != remove);
      data.secondaries = data.secondaries.filter((ps: PowerSet) => ps.name != remove);
    }
    const tag = `$archetype == @Class_${data.display_name}`;
    data.epics = epics.filter((set: PowerSet) => set.valid_for(tag));
    return new Archetype(data);
  }
}

export class City extends Serde {
  public revision: string;
  public archetypes: Archetype[];
  public pools: PowerSet[];
  public boosts: PowerSet[];

  /*
  // incarnates: Dict<PowerSet> = {}; // incarnates
  // accolades: Dict<PowerSet> = {}; // accolades
  set_bonuses: Dict<SetBonuses> = {}; // city_of_data/powers/set_bonus
  boost_sets: Dict<BoostSet> = {};
  /* */

  constructor(data?: City) {
    super();
    if (data) {
      this.deserialize(data);
    }
  }

  static fromIntermediate(data: City): City {
    data.archetypes = data.archetypes.map(Archetype.fromIntermediate);
    data.boosts = data.boosts.map(PowerSet.fromIntermediate);
    data.pools = data.pools.map(PowerSet.fromIntermediate);
    return new City(data);
  }

  static fromCityOfData(): City {
    const data = load("archetypes/index.json");
    const epics = PowerSet.fromCityOfData("epic");
    const archetypes = data.player_archetypes.map(
      (at: string) => Archetype.fromCityOfData(at, epics)
    );
    const boosts = PowerSet.fromCityOfData("boosts");
    const pools = PowerSet.fromCityOfData("pool");
    return new City({ ...data, archetypes: archetypes, pools: pools, boosts: boosts });
  }
}

export function reprocess(): void {
  const city = City.fromCityOfData();
  save("src/data.json", city);
}
