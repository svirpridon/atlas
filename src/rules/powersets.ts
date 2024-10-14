import { Cacheable } from "typescript-cacheable";

import { Power } from "./powers.ts";

export class PowerSet {
  constructor(
    public readonly name: string,
    public readonly full_name: string,
    public readonly display_name: string,
    public readonly _powers: Array<Power>,
  ) {}

  @Cacheable()
  public get powers(): Map<string, Power> {
    return new Map<string, Power>(this._powers.map((power: Power) => [power.name, power]));
  }

  public get tag(): string {
    return this.full_name;
  }

  public get category(): string {
    throw Error("Not Implemented");
  }

  public get maxSelected(): number {
    return 1;
  }
}

export class PrimaryPowerSet extends PowerSet {
  public get category(): string {
    return "Primary";
  }
}

export class SecondaryPowerSet extends PowerSet {
  public get category(): string {
    return "Secondary";
  }
}

export class EpicPowerSet extends PowerSet {
  public get category(): string {
    return "Epic";
  }
}

export class PoolPowerSet extends PowerSet {
  public get category(): string {
    return "Pool";
  }

  public get maxSelected(): number {
    return 4;
  }
}
