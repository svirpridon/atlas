import {} from "./boosts.ts";
import { Hero } from "../hero.ts";
import { Power } from "./powers.ts";
import { Serde, load, save } from "./utils.ts";

interface Dict<T> {
  [key: string]: T;
}

function apply<Type>(data: Dict<Type>, fn: any): Dict<Type> {
  return Object.fromEntries(Object.entries(data).map(fn));
}

function index<Type>(data: Type[], key: string): Dict<Type> {
  return Object.fromEntries(data.map((el: any) => [el[key], el]));
}

const mergePowerSets = [
  {
    src: "Arachnos_Soldier",
    dst: "Bane_Spider_Soldier",
    anti: "Training_Gadgets.Crab_Spider_Training",
  },
  {
    src: "Arachnos_Soldier",
    dst: "Crab_Spider_Soldier",
    anti: "Training_Gadgets.Bane_Spider_Training",
  },
  {
    src: "Training_and_Gadgets",
    dst: "Bane_Spider_Training",
    anti: "Arachnos_Soldiers.Crab_Spider_Soldier",
  },
  {
    src: "Training_and_Gadgets",
    dst: "Crab_Spider_Training",
    anti: "Arachnos_Soldiers.Bane_Spider_Soldier",
  },
  {
    src: "Widow_Training",
    dst: "Fortunata_Training",
    anti: "Teamwork.Widow_Teamwork",
  },
  {
    src: "Widow_Training",
    dst: "Night_Widow_Training",
    anti: "Teamwork.Fortunata_Teamwork",
  },
  {
    src: "Teamwork",
    dst: "Fortunata_Teamwork",
    anti: "Widow_Training.Night_Widow_Training",
  },
  {
    src: "Teamwork",
    dst: "Widow_Teamwork",
    anti: "Widow_Training.Fortunata_Training",
  },
];

const removePowerSets = [
  "Arachnos_Soldier",
  "Training_and_Gadgets",
  "Widow_Training",
  "Teamwork",
];

const skipPowerSets = ["pool.fitness", "pool.utility_belt"];

const maxPerCategory: Record<string, number> = {
  Primary: 1,
  Secondary: 1,
  Epic: 1,
  Pool: 4,
};

// Probably want multiple PowerSet subclasses -- Main(Pri/Sec/Epic), and Pools
export class PowerSet extends Serde {
  name!: string;
  category!: string;
  display_name!: string;
  display_help!: string;
  icon!: string;
  tag!: string;
  requires!: string;
  powers!: Power[];

  constructor(data?: PowerSet) {
    super();
    if (data) {
      this.deserialize(data);
    }
  }

  public conflicts(picks: PowerSet[]): boolean {
    // Is the category out of picks?
    const category = picks.filter((el) => el.category == this.category);
    if (category.length >= maxPerCategory[this.category]) {
      return true;
    }

    // If not, do any powers selected conflict with another set's powers? Eg claws and shield defense.
    return picks.some((el) => el.valid_for(`!${this.tag}`));
  }

  public valid_for(tag: string): boolean {
    return (
      this.requires.toLowerCase().includes(tag) ||
      this.powers.some((pwr: Power) => pwr.valid_for(tag))
    );
  }

  static fromIntermediate(data: PowerSet, category: string): PowerSet {
    data.powers = data.powers.map(Power.fromIntermediate);
    return new PowerSet({ ...data, category: category } as PowerSet);
  }

  static fromCityOfData(category: string): Dict<PowerSet> {
    // This method is weird because it loads a category of powersets
    // not an individual powerset.
    //
    // That category functionality should probably be a helper
    // function somewhere and this function should become pure
    // and just load a single powerset.
    const { powerset_names }: { powerset_names: string[] } = load(
      `powers/${category}/index.json`,
    ) as any;
    const sets = powerset_names
      .filter((name) => !skipPowerSets.includes(name))
      .map((name: string) => {
        const path = `powers/${category}/${name.split(".").pop()}`;
        const data = load(`${path}/index.json`) as any;
        const powers = data.power_names.map((power: string) =>
          Power.fromCityOfData(
            path,
            power.toLowerCase().split(".").pop() as string,
          ),
        );
        return [
          data.name,
          new PowerSet({ ...data, tag: name, powers: powers }),
        ];
      });
    return Object.fromEntries(sets);
  }
}

export interface IArchetype {
  name: string;
  display_name: string;
  icon: string;
  display_help: string;
  primaries: Dict<PowerSet>;
  secondaries: Dict<PowerSet>;
  epics: Dict<PowerSet>;
}

export class Archetype extends Serde implements IArchetype {
  public name!: string;
  public display_name!: string;
  public icon!: string;
  public display_help!: string;
  public primaries!: Dict<PowerSet>;
  public secondaries!: Dict<PowerSet>;
  public epics!: Dict<PowerSet>;

  constructor(data?: IArchetype) {
    super();
    if (data) {
      this.deserialize(data);
    }
  }

  public get powersets(): PowerSet[] {
    return [
      ...Object.values(this.primaries),
      ...Object.values(this.secondaries),
      ...Object.values(this.epics).toSorted((a: any, b: any) =>
        a.display_name < b.display_name ? -1 : 1,
      ),
    ];
  }

  static fromIntermediate({
    primaries,
    secondaries,
    epics,
    ...kwargs
  }: IArchetype): Archetype {
    return new Archetype({
      primaries: apply(primaries, ([k, v]: any) => [
        k,
        PowerSet.fromIntermediate(v, "Primary"),
      ]),
      secondaries: apply(secondaries, ([k, v]: any) => [
        k,
        PowerSet.fromIntermediate(v, "Secondary"),
      ]),
      epics: apply(epics, ([k, v]: any) => [
        k,
        PowerSet.fromIntermediate(v, "Epic"),
      ]),
      ...kwargs,
    });
  }

  static mergePowers(
    sets: Dict<PowerSet>,
    src: string,
    dst: string,
    anti: string,
  ): void {
    const from = sets[src];
    const to = sets[dst];
    if (from && to) {
      to.powers = [...from.powers, ...to.powers].sort(
        (l, r) => l.available_level - r.available_level,
      );
      to.requires = `!${anti}`.toLowerCase();
    }
  }

  static fromCityOfData(name: string, epics: PowerSet[]): Archetype {
    const data: any = load(`archetypes/${name}.json`);
    data.primaries = PowerSet.fromCityOfData(
      data.primary_category.toLowerCase(),
    );
    data.secondaries = PowerSet.fromCityOfData(
      data.secondary_category.toLowerCase(),
    );
    // Process spiders and widows to merge their 1-24 and 24+ powersets.
    for (const { src, dst, anti } of mergePowerSets) {
      Archetype.mergePowers(data.primaries, src, dst, anti);
      Archetype.mergePowers(data.secondaries, src, dst, anti);
    }
    for (const remove of removePowerSets) {
      for (const hash of [data.primaries, data.secondaries]) {
        if (Object.hasOwn(hash, remove)) {
          delete hash[remove];
        }
      }
    }
    const tag = `$archetype == @class_${data.name}`;
    data.epics = index(
      epics.filter((v) => v.valid_for(tag)),
      "name",
    );
    return new Archetype(data);
  }
}

interface CityType {
  revision: string;
  archetypes: Dict<Archetype>;
  pools: Dict<PowerSet>;
  boosts: Dict<PowerSet>;
}

export class City extends Serde implements CityType {
  public revision!: string;
  public archetypes!: Dict<Archetype>;
  public pools!: Dict<PowerSet>;
  public boosts!: Dict<PowerSet>;

  /*
  // incarnates: Dict<PowerSet> = {}; // incarnates
  // accolades: Dict<PowerSet> = {}; // accolades
  set_bonuses: Dict<SetBonuses> = {}; // city_of_data/powers/set_bonus
  boost_sets: Dict<BoostSet> = {};
  /* */

  constructor(data?: CityType) {
    super();
    if (data) {
      this.deserialize(data);
    }
  }

  public forHero({ archetype, powersets }: Hero) {
    const at = archetype ? this.archetypes[archetype] : null;
    const pools = Object.values(this.pools);
    const all_sets: PowerSet[] = at ? [...at.powersets, ...pools] : [];
    const sets_selected = all_sets.filter((el) => powersets.includes(el.name));
    const sets_available = all_sets.filter(
      (el) => sets_selected.includes(el) || !el.conflicts(sets_selected),
    );

    return {
      archetypes: Object.values(this.archetypes) as Archetype[],
      archetype: at,
      powersets_available: sets_available,
      powersets_selected: sets_selected,
    };
  }

  static fromIntermediate({
    archetypes,
    pools,
    boosts,
    ...kwargs
  }: City): City {
    return new City({
      archetypes: apply(archetypes, ([k, v]: any) => [
        k,
        Archetype.fromIntermediate(v),
      ]),
      pools: apply(pools, ([k, v]: any) => [
        k,
        PowerSet.fromIntermediate(v, "Pool"),
      ]),
      boosts: apply(boosts, ([k, v]: any) => [
        k,
        PowerSet.fromIntermediate(v, "Boosts"),
      ]),
      ...kwargs,
    });
  }

  static fromCityOfData(): City {
    const data: any = load("archetypes/index.json");
    const epics = Object.values(PowerSet.fromCityOfData("epic"));
    const archetypes = Object.fromEntries(
      data.player_archetypes.map((at: string) => [
        at,
        Archetype.fromCityOfData(at, epics),
      ]),
    );
    const boosts = PowerSet.fromCityOfData("boosts");
    const pools = PowerSet.fromCityOfData("pool");
    return new City({
      revision: data?.revision,
      archetypes: archetypes,
      pools: pools,
      boosts: boosts,
    });
  }
}

export function reprocess(): void {
  const city = City.fromCityOfData();
  save("src/data.json", city);
}
