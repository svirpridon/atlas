// import { Cacheable } from "typescript-cacheable";

import { Power } from "./powers.ts";

interface PowerSetType {
  name: string;
  full_name: string;
  display_name: string;
  powers: Map<string, Power>;
}

export class PowerSet implements PowerSetType {
  name: string;
  full_name: string;
  display_name: string;
  powers: Map<string, Power>;

  constructor({ name, full_name, display_name, powers }: PowerSetType) {
    this.name = name;
    this.full_name = full_name;
    this.display_name = display_name;
    this.powers = powers;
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
  // Override the "is this available to this pick" method
  // to allow primarypowerset powers (only) on slot 1
}

export class SecondaryPowerSet extends PowerSet {
  public get category(): string {
    return "Secondary";
  }
  // Override the "is this available to this pick" method
  // to allow secondarypowerset powers (only) on slot 2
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
