import { Cacheable } from "typescript-cacheable";

import { Power } from "./powers.ts";
import { PowerSet } from "./powersets.ts";

interface ArchetypeType {
  name: string;
  display_name: string;
  icon: string;
  powersets: Map<string, PowerSet>;
}

export class Archetype implements ArchetypeType {
  name: string;
  display_name: string;
  icon: string;
  powersets: Map<string, PowerSet>;

  constructor({ name, display_name, icon, powersets }: ArchetypeType) {
    this.name = name;
    this.display_name = display_name;
    this.icon = icon;
    this.powersets = powersets;
  }

  @Cacheable()
  public get powers(): Map<string, Power> {
    return new Map<string, Power>([...this.powersets.values()].flatMap((powerset: PowerSet) => [...powerset.powers]));
  }
}
