// import { Cacheable } from "typescript-cacheable";
import { PowerType } from "./defs.ts";

export type PowerDamage = [string, string, number, boolean];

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
}

type PowerParams = ConstructorParameters<typeof Power>;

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
