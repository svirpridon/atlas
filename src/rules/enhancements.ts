import { BoostFlag, BoostsetFlag } from "./defs.ts";
import type { Power } from "./powers.ts";

// Flags are combined with + and can pass 32 bits, so test them without bitwise &.
export function hasFlag(value: number, flag: number): boolean {
  return Math.floor(value / flag) % 2 === 1;
}

// Attuned pieces belong to the set of the crafted piece they're named after.
export const craftedName = (name: string) => name.replace(/^attuned_/, "crafted_");

// One enhancement type a piece improves: [type, strength table, scale].
// Types are the game's boost type names, e.g. "Damage", "EnduranceDiscount", "Recharge".
export type PieceBoost = [string, string, number];

// Damage a piece has a chance to do to the foe a power hits: [damage type, archetype table,
// scale (times the expected ticks), procs per minute, flat chance]. A PPM proc's chance per
// use depends on the power it's in (see procChance); older procs have a flat chance (ppm 0).
export type PieceProc = [string, string, number, number, number];

// Foes' damage resistance a piece has a chance to lower: [damage types, archetype table,
// scale (the size of the debuff), seconds, procs per minute].
export type PieceDebuff = [Array<string>, string, number, number, number];

// What a piece has a chance to give the character for a while: [stat, value, seconds, procs
// per minute], e.g. Force Feedback's ["Recharge", 1, 5, 2].
export type PieceBuff = [string, number, number, number];

export class Enhancement {
  constructor(
    public readonly name: string,
    public readonly display_name: string,
    public readonly icon: string,
    public readonly attuned: boolean,
    public readonly boostable: boolean,
    public readonly slot_requires: string,
    // The enhancement types (BoostFlag) a power must accept to take this piece.
    public readonly boosts_allowed: number,
    public readonly boosts: Array<PieceBoost>,
    // What it does for the character just by being slotted (Numina's +Regeneration):
    // [stat, value], stats named as set bonuses' are.
    public readonly globals: Array<[string, number]>,
    public readonly procs: Array<PieceProc> = [],
    public readonly debuffs: Array<PieceDebuff> = [],
    public readonly buffs: Array<PieceBuff> = [],
  ) {}

  // "Bonesnap: Damage/Endurance" -> "Damage/Endurance". ATO pieces repeat a colon
  // ("Brute's Fury: Accuracy/...") and some end in the archetype ("(Brute)").
  public get pieceName(): string {
    return this.display_name
      .split(": ")
      .at(-1)!
      .replace(/ \([^)]*\)$/, "");
  }

  // "Invention: Accuracy" -> "Accuracy"
  public get shortName(): string {
    return this.display_name.replace(/^Invention: /, "");
  }

  public get isBasicIO(): boolean {
    return this.name.startsWith("crafted_") && this.display_name.startsWith("Invention: ");
  }

  // Strength of each type this piece improves at the given level, e.g. { Damage: 0.265 }.
  public strengths(tables: Record<string, Array<number>>, level: number): Record<string, number> {
    const result: Record<string, number> = {};
    for (const [type, table, scale] of this.boosts) {
      const values = tables[table];
      if (values) {
        const index = Math.min(Math.max(level, 1), values.length) - 1;
        result[type] = (result[type] ?? 0) + values[index] * scale;
      }
    }
    return result;
  }
}

export class SetBonus {
  constructor(
    // The game's bonus power(s), e.g. "Set_Bonus.Set_Bonus.Improved_Regeneration_4": a character
    // gets the same one at most five times (the rule of five).
    public readonly id: string,
    // Pieces from the set slotted in one power to get this bonus.
    public readonly min_boosts: number,
    // For a unique piece's bonus (e.g. Luck of the Gambler's global recharge): that piece.
    public readonly piece: string,
    public readonly text: string,
    // What it raises, for ranking sets: [["Recharge", 0.05], ["Defense (Melee)", 0.0125]].
    public readonly stats: Array<[string, number]>,
  ) {}
}

export class BoostSet {
  constructor(
    public readonly name: string,
    public readonly display_name: string,
    public readonly category: number, // BoostsetFlag
    public readonly rarity: string,
    public readonly min_level: number,
    public readonly max_level: number,
    // One piece name per slot in the set, in the game's order.
    public readonly pieceNames: Array<string>,
    public readonly bonuses: Array<SetBonus>,
  ) {}

  // How much of a stat the whole set gives: every bonus, every unique piece.
  public bonusTotal(stat: string): number {
    return this.bonuses.reduce(
      (sum, bonus) => sum + bonus.stats.filter(([s]) => s === stat).reduce((acc, [, value]) => acc + value, 0),
      0,
    );
  }

  public get categoryName(): string {
    return (BoostsetFlag[this.category] ?? "").replace(/___/g, " & ").replace(/_/g, " ");
  }

  // Archetype sets scale to the character's level; other sets have a level range.
  public get scales(): boolean {
    return this.min_level <= 1 && this.max_level <= 1;
  }
}

// Enhancement diversification: past each tier's start, only `handicap` of the
// extra strength counts. Tiers are [start, handicap].
export function diversify(total: number, tiers: Array<[number, number]>): number {
  let result = Math.min(total, tiers[0]?.[0] ?? total);
  for (let i = 0; i < tiers.length; i++) {
    const [start, handicap] = tiers[i];
    const end = tiers[i + 1]?.[0] ?? Infinity;
    if (total > start) {
      result += (Math.min(total, end) - start) * handicap;
    }
  }
  return result;
}

// Whether a power takes enhancements of a boost type ("Damage", "Recharge", ...).
export function acceptsBoost(power: Power, type: string): boolean {
  const flag = boostTypeFlags[type];
  return flag !== undefined && hasFlag(power.boosts_allowed, flag);
}

// Game boost type name -> the power's BoostFlag that accepts it.
export const boostTypeFlags: Record<string, BoostFlag> = {
  Accuracy: BoostFlag.Enhance_Accuracy,
  Buff_Defense: BoostFlag.Enhance_Defense,
  Buff_ToHit: BoostFlag.Enhance_ToHit_Buffs,
  Confuse: BoostFlag.Enhance_Confuse,
  Damage: BoostFlag.Enhance_Damage,
  Debuff_Defense: BoostFlag.Enhance_Defense_DeBuff,
  Debuff_ToHit: BoostFlag.Enhance_ToHit_DeBuffs,
  EnduranceDiscount: BoostFlag.Reduce_Endurance_Cost,
  Endurance_Drain: BoostFlag.Enhance_Endurance_Modification,
  Fear: BoostFlag.Enhance_Fear,
  Heal: BoostFlag.Enhance_Heal,
  Hold: BoostFlag.Enhance_Hold,
  Immobilize: BoostFlag.Enhance_Immobilization,
  Interrupt: BoostFlag.Reduce_Interrupt_Time,
  Jump: BoostFlag.Enhance_Jump,
  Knockback: BoostFlag.Enhance_KnockBack,
  Range: BoostFlag.Enhance_Range,
  Recharge: BoostFlag.Enhance_Recharge_Speed,
  Recovery: BoostFlag.Enhance_Endurance_Modification,
  Res_Damage: BoostFlag.Enhance_Damage_Resistance,
  Sleep: BoostFlag.Enhance_Sleep,
  Slow: BoostFlag.Enhance_Slow_Movement,
  SpeedFlying: BoostFlag.Enhance_Flying_Speed,
  SpeedRunning: BoostFlag.Enhance_Running_Speed,
  Stun: BoostFlag.Enhance_Disorient,
  Taunt: BoostFlag.Enhance_Threat_Duration,
};
