// construct classes that translate the city of data
// it'll be easier and shorter
// load the city of data into the classes using reflection if possible
// reflection means specify the parameters once

import { Cacheable } from "typescript-cacheable";

import { Archetype } from "./archetypes.ts";
import { Power } from "./powers.ts";
import { PowerSet } from "./powersets.ts";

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

  @Cacheable()
  public get allBoosts(): Array<Power> {
    return [...this.boosts.values()].flatMap((boost: PowerSet) => [...boost.powers.values()]);
  }
}

export * from "./archetypes.ts";
export * from "./powers.ts";
export * from "./powersets.ts";
