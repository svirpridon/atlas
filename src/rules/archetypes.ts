import { PowerSet } from "./powersets.ts";

export interface ArchetypeLimits {
  hit_points: number;
  hp_cap: number;
  absorb_cap: number;
  resistance_cap: number;
  // Damage and recharge caps count the base: 7 is +600%.
  damage_cap: number;
  recharge_cap: number;
  to_hit_base: number;
  // Regeneration and recovery are the share of max HP / endurance restored per minute... see stats.
  regeneration_base: number;
  regeneration_cap: number;
  recovery_base: number;
  recovery_cap: number;
  max_endurance: number;
  max_endurance_cap: number;
  // Brutes: damage per point of Fury (0 for everyone else).
  fury_damage: number;
}

export class Archetype {
  constructor(
    public readonly name: string,
    public readonly display_name: string,
    public readonly icon: string,
    // Level 50 values of the archetype's tables, e.g. { Melee_Damage: -41.7, Melee_Buff_Def: 0.075 }.
    public readonly tables: Record<string, number>,
    public readonly sets: Array<PowerSet>,
    // Level 50 bases and caps.
    public readonly limits: ArchetypeLimits,
  ) {
    this.powersets = new Map(sets.map((powerset) => [powerset.name, powerset]));
  }

  public readonly powersets: Map<string, PowerSet>;
}
