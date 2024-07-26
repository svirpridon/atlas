// import { Cacheable } from "typescript-cacheable";

import { Aspect, Attributes, Type } from "./defs.ts";

export class BoostSet {
  constructor(
    public readonly name: string,
    public readonly display_name: string,
    public readonly icon: string,
  ) {}
}

export class SetBonusBoostSet extends BoostSet {
  // need something for the boost set bonuses here
}

// HP is handled like a buff's value
// buffs and hp use type: magnitude
// Mez use type: duration
// I have no idea what aspect is
//
// subclass enhances for mag and duration?
//
// do durations matter? Are they only on offensive
// mez and all we need is to be able to display them?

export class Effects {
  // needs chance and ppm from the effects entry?
  // needs to filter out is_pvp: PVP_ONLY effects
  constructor(
    public readonly chance: number, // % chance of this firing -- only for powers
    public readonly ppm: number, // ppm of this -- mostly in boosts but one blaster power uses
    public readonly attrib: Array<Attributes>,
    public readonly type: Type,
    public readonly aspect: Aspect,
    public readonly table: Array<number>, // the level 1 to 50 table scale multiplies
    public readonly scale: number, // multiplier to the table to get the value for this boost
  ) {}

  // probably should grab flags for MainTargetOnly
  // to be able to more accurately calculate damage?
}

export class Boost {
  constructor(
    public readonly name: string,
    public readonly display_name: string,
    public readonly set: BoostSet,
    public readonly min_level: number, // boost_info->min(min_slot_level+1+3, 50)
    public readonly max_level: number,
    public readonly effects: Array<Effects>, // filter out pvp only
  ) {}

  public numberAllowed(): number {
    return 0;
  }
}

type BoostParams = ConstructorParameters<typeof Boost>;

export class SOBoost extends Boost {
  constructor(
    public readonly icon: string,
    ...args: BoostParams
  ) {
    super(...args);
  }
}

export class IOBoost extends Boost {
  constructor(
    public readonly icon: string,
    ...args: BoostParams
  ) {
    super(...args);
  }
}

export class SetIOBoost extends Boost {
  constructor(
    public readonly set: SetBonusBoostSet,
    // Should this be unique as a boolean instead?
    public readonly number_allowed: number,
    ...args: BoostParams
  ) {
    super(...args);
  }

  public get icon(): string {
    return this.set.icon;
  }

  public numberAllowed(): number {
    return this.number_allowed;
  }
}
