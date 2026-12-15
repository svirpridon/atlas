import { PowerType } from "./defs.ts";

export type PowerDamage = [string, string, number, boolean];
// Something a power does to the character: [stat, archetype table, scale, enhancement type
// ("" if nothing enhances it), seconds a click's effect lasts (0 while a toggle or auto runs),
// the most foes it comes once for (Consume Psyche's regeneration per foe hit; 0 when it
// comes once whatever the foes)].
// Stats are named as set bonuses are: "Defense (Melee)", "Resistance (Fire)", "Recharge", ...
export type SelfEffect = [string, string, number, string, number, number];

// How many times an effect counts with `foes` foes around the character.
export function foeCount([, , , , , cap]: SelfEffect, foes: number): number {
  return cap ? Math.min(foes, cap) : 1;
}

export class Power {
  constructor(
    public readonly type: PowerType,
    public readonly full_name: string,
    public readonly display_name: string,
    public readonly icon: string,
    public readonly requires: string,
    public readonly auto_issue: boolean,
    public readonly available_level: number,
    public readonly accuracy: number,
    public readonly range: number,
    public readonly activation_time: number,
    public readonly recharge_time: number,
    public readonly endurance_cost: number,
    public readonly boosts_allowed: number, // BoostFlag
    public readonly allowed_boostset_cats: number, // BoostsetFlag
    public readonly ignore_strength: boolean,
    public readonly strengths_disallowed: number, // StrengthFlag
    public readonly display_short_help: string,
    // Damage done to each foe in PvE: [type, archetype table, scale, enhanceable].
    public readonly damage: Array<PowerDamage>,
    // What it does to the character itself (see SelfEffect).
    public readonly self: Array<SelfEffect>,
    // How often a toggle charges its endurance cost, in seconds.
    public readonly activate_period: number,
    // A toggle that's off unless turned on: travel (Sprint, Fly), forms, Hibernate.
    public readonly default_off: boolean,
    // Whether it rolls to hit: it affects foes and isn't autohit against them.
    public readonly hit_check: boolean = false,
    // The most foes it affects at once: 1 for one target, its cap for an area (255 for no cap).
    public readonly max_targets: number = 1,
    // Foes' damage resistance it lowers (see FoeDebuff).
    public readonly debuffs: Array<FoeDebuff> = [],
    // For a power that does its damage through a pseudopet (Rain of Fire, Sonic Boom): the
    // pseudopet's radius and life in seconds. Procs slotted in it go off from the pseudopet.
    public readonly pseudopet: [number, number] | null = null,
    // ADD: target_type
  ) {}

  public availableAt(level: number): boolean {
    return !this.auto_issue && this.available_level <= level;
  }

  public get name(): string {
    // Can't be undefined; full_name always contains a "."
    return this.full_name.split(".").at(-1)!;
  }

  public get pool(): string {
    // Can't be undefined, full_name always contains a "."
    return this.full_name.split(".").at(0)!;
  }

  public get tag(): string {
    return this.full_name;
  }

  // A click whose effect on the character lasts a while (Hasten, Build Up): one the build can
  // say it uses or not.
  public get timedBuff(): boolean {
    return this.type === PowerType.Click && this.self.some(([, , , , duration]) => duration > 0);
  }
}

type PowerParams = ConstructorParameters<typeof Power>;

// Foes' damage resistance a power lowers when it hits: [damage types, archetype table, scale
// (the size of the debuff), seconds, chance].
export type FoeDebuff = [Array<string>, string, number, number, number];

// What kind of power it is, for slotting suggestions: how it's used and what sets it takes.
export const kindOf = (power: Power) => `${PowerType[power.type]}:${power.allowed_boostset_cats}`;

export class SingleTargetPower extends Power {}

export class AreaPower extends Power {
  constructor(
    public readonly max_targets_expression: string,
    public readonly radius: number,
    ...args: PowerParams
  ) {
    super(...args);
  }
}

export class ConePower extends Power {
  constructor(
    public readonly arc: number,
    ...args: PowerParams
  ) {
    super(...args);
  }
}

export class ChainPower extends Power {
  constructor(
    public readonly chain_target_expr: string,
    public readonly chain_delay: number,
    public readonly chain_effect_expr: string,
    public readonly chain_forks: Array<number>,
    public readonly chain_into_power_name: any,
    public readonly chain_into_optional: any,
    ...args: PowerParams
  ) {
    super(...args);
  }
}
