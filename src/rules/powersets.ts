import { Power } from "./powers.ts";

export class PowerSet {
  constructor(
    public readonly name: string,
    public readonly full_name: string,
    public readonly display_name: string,
    public readonly _powers: Array<Power>,
  ) {
    this.powers = new Map(_powers.map((power) => [power.name, power]));
  }

  public readonly powers: Map<string, Power>;

  // The set's game name, which requirements use: "Epic.Arctic_Mastery" for Ice Mastery.
  public get tag(): string {
    return `${this.full_name.split(".")[0]}.${this.name}`;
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

// The inherent powers characters start with and can slot (Fitness, Sprint, Brawl): never
// picked, so never offered as a powerset.
export class InherentPowerSet extends PowerSet {
  public get category(): string {
    return "Inherent";
  }

  public get maxSelected(): number {
    return 0;
  }
}

// An incarnate slot (Alpha, Judgement, ...): one power from it can be slotted at level 50.
// Not a powerset people pick, so never offered as one.
export class IncarnatePowerSet extends PowerSet {
  public get category(): string {
    return "Incarnate";
  }

  public get maxSelected(): number {
    return 0;
  }
}
