import { Cacheable } from "typescript-cacheable";

import { Power } from "./powers.ts";
import { PowerSet } from "./powersets.ts";

export class Archetype {
  constructor(
    public readonly name: string,
    public readonly display_name: string,
    public readonly icon: string,
    public readonly powersets: Map<string, PowerSet>,
  ) {}

  @Cacheable()
  public get powers(): Map<string, Power> {
    return new Map<string, Power>([...this.powersets.values()].flatMap((powerset: PowerSet) => [...powerset.powers]));
  }
}
