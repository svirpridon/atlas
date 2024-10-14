// construct classes that translate the city of data
// it'll be easier and shorter
// load the city of data into the classes using reflection if possible
// reflection means specify the parameters once

import { Cacheable } from "typescript-cacheable";

import { Archetype } from "./archetypes.ts";
import { Power } from "./powers.ts";
import { PowerSet } from "./powersets.ts";

export class Ruleset {
  constructor(
    public readonly revision: string,
    public readonly _archetypes: Array<Archetype>,
    public readonly _boosts: Array<PowerSet>,
  ) {}

  @Cacheable()
  public get archetypes(): Map<string, Archetype> {
    return new Map<string, Archetype>(this._archetypes.map((at: Archetype) => [at.name, at]));
  }

  @Cacheable()
  public get boosts(): Map<string, PowerSet> {
    return new Map<string, PowerSet>(this._boosts.map((ps: PowerSet) => [ps.name, ps]));
  }

  @Cacheable()
  public get allBoosts(): Array<Power> {
    return [...this.boosts.values()].flatMap((boost: PowerSet) => [...boost.powers.values()]);
  }
}
