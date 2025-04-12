// rename to enhancements fix index.ts
//
// import { Cacheable } from "typescript-cacheable";

import { Aspect, Attributes, Type } from "./defs.ts";

// Loaded from city_of_data/powers/boosts/${foo}/${foo}.json
export class Enhancement {
  constructor(
    public readonly name: string,
    public readonly display_name: string,
    public readonly display_help: string,
    public readonly icon: string,
    // boosts_allowed -- does this string array have relevance to
    //    what powers an enhancement can be slotted in?
    // boost_info data
    public readonly attuned: boolean,
    public readonly boostable: boolean,
    public readonly slot_requires: string,
    // effects array
    //    ppm
    //    flags (some have them?)
    //    child_effects (two have them)
    //    requires_expression: may need to discard pvp effects here?
    //    tags: always singular list, may or may not be needed?
    //
    // effects templates subarray
    //    application_period ???
    //    aspect: what type of thing/how this buffs?
    //    attribs: what traits this buffs?
    //    duration: how long -- not sure we care here?
    //    flags: might matter if we had a fully generic calculation like
    //        coh does but won't matter if any specialization
    //    magnitude: for control procs
    //    scale: used in the math
    //    stack: how this does stacking. Probably only need a bool to
    //        indicate it does stacking -- if we need it at all
    //    stack_key: if we care about stacking above
    //    stack_limit: if we care about stacking above
    //    table: where to look up base numbers for math
    //    type: magnitude or duration -- maybe not needed?
    //        Maybe redundant to aspect?
    //
    // effects templates params subarray
    //    power_names: may be a link to what this actually grants?
    //    tags: singular list that makes little sense
    //    type: what happens when this template is triggered? maybe?
  ) {}
}

// Load the contents of city_of_data/boost_sets/setname.json
export class BoostSet {
  constructor(
    public readonly name: string,
    public readonly display_name: string,
    public readonly icon: string,
    public readonly bonuses: Array<SetBonus>, // use `|| []`
  ) {}
}

export class SetBonus {
  constructor(
    public readonly min_boosts: number,
    public readonly max_boosts: number,
    public readonly auto_powers: Array<string>,
    // bonus_power?
    // requires?
    // is_pvp_bonus? -> Don't keep pvp boosts
  ) {}
}

// Set bonus power defninitions are
// Load contents of city_of_data/powers/set_bonus/set_bonus/whatever.json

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
    public readonly set: BoostSet,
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
