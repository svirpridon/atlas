// construct classes that translate the city of data
// it'll be easier and shorter
// load the city of data into the classes using reflection if possible
// reflection means specify the parameters once

import { Archetype } from "./archetypes.ts";
import { BoostSet, Enhancement } from "./enhancements.ts";
import { InherentPowerSet } from "./powersets.ts";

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
    // Slottable powers every character has without picking them.
    public readonly inherents: InherentPowerSet,
    // The level each added enhancement slot is granted at, in order: 3, 3, 5, ... 50, 50, 50.
    public readonly slot_levels: Array<number>,
    // The level the first, second, ... pool powerset opens up at: 4, 6, 8, 10.
    public readonly pool_levels: Array<number>,
    // The level the epic powerset opens up at.
    public readonly epic_level: number,
  ) {
    this.archetypes = new Map(_archetypes.map((at) => [at.name, at]));
    this.boosts = new Map(_boosts.map((enh) => [enh.name, enh]));
    // Sets list their crafted pieces; attuned versions belong to the same set.
    this.setOf = new Map(
      boostSets.flatMap((set) =>
        set.pieceNames.flatMap((name) => [
          [name, set] as [string, BoostSet],
          [name.replace(/^crafted_/, "attuned_"), set] as [string, BoostSet],
        ]),
      ),
    );
  }

  public readonly archetypes: Map<string, Archetype>;
  public readonly boosts: Map<string, Enhancement>;
  // The set each piece belongs to, by piece name.
  public readonly setOf: Map<string, BoostSet>;
}
