import { Cacheable } from "typescript-cacheable";

import { PowerSet } from "./powersets.ts";

export class Archetype {
  constructor(
    public readonly name: string,
    public readonly display_name: string,
    public readonly icon: string,
    // Level 50 values of the archetype's damage tables, e.g. { Melee_Damage: -41.7 }.
    public readonly tables: Record<string, number>,
    public readonly sets: Array<PowerSet>,
  ) {}

  @Cacheable()
  public get powersets(): Map<string, PowerSet> {
    return new Map<string, PowerSet>(this.sets.map((powerset: PowerSet) => [powerset.name, powerset]));
  }
}
