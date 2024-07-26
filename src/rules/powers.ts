// import { Cacheable } from "typescript-cacheable";

export class Power {
  constructor(
    public readonly type: string,
    public readonly name: string,
    public readonly full_name: string,
    public readonly display_name: string,
    public readonly icon: string,
    public readonly requires: string,
    public readonly auto_issue: string, // boolean,
    public readonly available_level: number,
    public readonly accuracy: number,
    public readonly range: number,
    public readonly activation_time: number,
    public readonly recharge_time: number,
    public readonly endurance_cost: number,
    public readonly boosts_allowed: string, // Array<string>, // TODO load and filter the boosts
    public readonly allowed_boostset_cats: string, // Array<string>, // TODO load and filter the sets
    public readonly ignore_strength: string, // boolean,
    public readonly strengths_disallowed: string, // Array<string>,
  ) {}

  public availableAt(level: number): boolean {
    return !(this.auto_issue === "true") && this.available_level <= level;
  }

  public get tag(): string {
    return this.full_name;
  }
}

type PowerParams = ConstructorParameters<typeof Power>;

export class SingleTargetPower extends Power {}

export class MultiTargetPower extends Power {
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
export class AreaPower extends Power {}
export class LocationPower extends Power {
  // radius for the entity it creates?
  //
  // Is this just an AreaPower that does
  // a special lookup to the summoned
  // entity to find the radius and damage
  // it does, instead of it being directly
  // listed?
}

export class ChainPower extends Power {
  constructor(
    public readonly chain_target_expr: string,
    public readonly chain_delay: number,
    public readonly chain_effect_expr: string,
    public readonly chain_forks: string, // Array<number>,
    public readonly chain_into_power_name: any,
    public readonly chain_into_optional: any,
    ...args: PowerParams
  ) {
    super(...args);
  }
}
