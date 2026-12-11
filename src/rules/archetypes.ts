import { PowerSet } from "./powersets.ts";

export class Archetype {
  constructor(
    public readonly name: string,
    public readonly display_name: string,
    public readonly icon: string,
    // Level 50 values of the archetype's damage tables, e.g. { Melee_Damage: -41.7 }.
    public readonly tables: Record<string, number>,
    public readonly sets: Array<PowerSet>,
  ) {
    this.powersets = new Map(sets.map((powerset) => [powerset.name, powerset]));
  }

  public readonly powersets: Map<string, PowerSet>;
}
