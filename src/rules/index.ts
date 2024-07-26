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
    public readonly archetypes: Map<string, Archetype>,
    public readonly boosts: Map<string, PowerSet>,
  ) {}

  @Cacheable()
  public get allBoosts(): Array<Power> {
    return [...this.boosts.values()].flatMap((boost: PowerSet) => [...boost.powers.values()]);
  }
}

export * from "./archetypes.ts";
export * from "./powers.ts";
export * from "./powersets.ts";
