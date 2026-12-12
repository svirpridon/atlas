// construct classes that translate the city of data
// it'll be easier and shorter
// load the city of data into the classes using reflection if possible
// reflection means specify the parameters once

import { Archetype } from "./archetypes.ts";
import { BoostSet, Enhancement } from "./enhancements.ts";
import { IncarnatePowerSet, InherentPowerSet } from "./powersets.ts";

// The level superior pieces can be slotted at.
export const SUPERIOR_LEVEL = 50;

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
    // The incarnate slots, each with the powers it can hold (tier 4 only).
    public readonly incarnates: Array<IncarnatePowerSet>,
    // What each Alpha power adds to the enhancement of every power that takes the type, by
    // full name: [type, part diversification applies to, part it doesn't].
    public readonly incarnate_boosts: Record<string, Array<[string, number, number]>>,
    // The level shift each incarnate power gives, by full name: [everywhere, only in
    // incarnate content (trials, Dark Astoria and the like)].
    public readonly incarnate_shifts: Record<string, [number, number]>,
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
    // Archetype and winter sets come in a standard version and a superior one (level 50 only,
    // made with a catalyst). A build always has the version for its level: see pieceAt.
    const byDisplayName = new Map(boostSets.map((set) => [set.display_name, set]));
    this.versions = new Map();
    this.pieceVersions = new Map();
    for (const superior of boostSets) {
      const standard = byDisplayName.get(superior.display_name.replace(/^Superior /, ""));
      if (!standard || standard === superior) {
        continue;
      }
      this.versions.set(standard, [standard, superior]);
      this.versions.set(superior, [standard, superior]);
      standard.pieceNames.forEach((name, i) => {
        const pair: [string, string] = [name, superior.pieceNames[i]];
        this.pieceVersions.set(name, pair);
        this.pieceVersions.set(superior.pieceNames[i], pair);
      });
    }
  }

  // Sets with a superior version: [standard, superior], by either.
  private readonly versions: Map<BoostSet, [BoostSet, BoostSet]>;
  // Their pieces, the same way.
  private readonly pieceVersions: Map<string, [string, string]>;

  // The version of a piece a character of this level slots: superior at 50 (catalysts are
  // cheap enough that nobody slots the standard one there), standard below.
  public pieceAt(name: string, level: number): string {
    const pair = this.pieceVersions.get(name);
    return pair ? pair[level >= SUPERIOR_LEVEL ? 1 : 0] : name;
  }

  // The same for a set; sets without a superior version are themselves.
  public setAt(set: BoostSet, level: number): BoostSet {
    const pair = this.versions.get(set);
    return pair ? pair[level >= SUPERIOR_LEVEL ? 1 : 0] : set;
  }

  public readonly archetypes: Map<string, Archetype>;
  public readonly boosts: Map<string, Enhancement>;
  // The set each piece belongs to, by piece name.
  public readonly setOf: Map<string, BoostSet>;
}
