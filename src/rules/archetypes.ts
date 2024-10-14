import { Cacheable } from "typescript-cacheable";

import { Power } from "./powers.ts";
import { PowerSet } from "./powersets.ts";

export class Archetype {
  constructor(
    public readonly name: string,
    public readonly display_name: string,
    public readonly icon: string,
    public readonly sets: Array<PowerSet>,
  ) {}

  @Cacheable()
  public get powersets(): Map<string, PowerSet> {
    return new Map<string, PowerSet>(this.sets.map((powerset: PowerSet) => [powerset.name, powerset]));
  }

  @Cacheable()
  public get powers(): Map<string, Power> {
    const powers = this.sets.flatMap((powerset: PowerSet) => [...powerset.powers]);
    return new Map<string, Power>(powers);
  }
}
