// construct classes that translate the city of data
// it'll be easier and shorter
// load the city of data into the classes using reflection if possible
// reflection means specify the parameters once

import { Cacheable } from "typescript-cacheable";

import { Archetype } from "./archetypes.ts";
import { BoostSet, Enhancement } from "./enhancements.ts";

export class Ruleset {
  constructor(
    public readonly revision: string,
    public readonly _archetypes: Array<Archetype>,
    public readonly _boosts: Array<Enhancement>,
    public readonly boostSets: Array<BoostSet>,
    // Enhancement strength by level for each table pieces use (index 0 is level 1).
    public readonly strengthTables: Record<string, Array<number>>,
    // Enhancement diversification tiers by boost type, with a "default".
    public readonly diversification: Record<string, Array<[number, number]>>,
    // The character level of each power pick, in order: 1, 1, 2, 4, ... 49.
    public readonly power_levels: Array<number>,
  ) {}

  @Cacheable()
  public get archetypes(): Map<string, Archetype> {
    return new Map<string, Archetype>(this._archetypes.map((at: Archetype) => [at.name, at]));
  }

  @Cacheable()
  public get boosts(): Map<string, Enhancement> {
    return new Map<string, Enhancement>(this._boosts.map((enh: Enhancement) => [enh.name, enh]));
  }
}
