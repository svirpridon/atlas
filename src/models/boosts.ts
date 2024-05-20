import { PowerBase } from "./powers.ts";
import { Serde } from "./utils.ts";

export class SetBonus extends PowerBase {
  number_allowed!: number; // they are all 5 but hey, we can get it from the data
}

export class Boost extends PowerBase {
  // Need to overwrite stuff?
  //   requires <= boost_info.slot_requires
  //   type <= boost_info.boost_type
  //   icon <= boost_info.icon
  // TODO: add the boost set if it is recorded
  // then to calculate boosts from that we can just count up
  // enhancements and look up the present sets to award bonuses
}

export class BoostSetBonus extends Serde {
  min_boosts!: number; // io count more than equal to this
  max_boosts!: number; // io count less than equal to this -- this may be always big enough to not matter?
  auto_powers!: string[]; // powers to automatically grant
  // This requires is used to grant things like impervium armor's unique.
  // I think this is done to prevent RSK scaling from impacting the size
  // of the bonus. If it was directly done by the IO, it'd get nerfed
  // when you RSK'd.
  requires!: string;
}

export class BoostSet extends Serde {
  name!: string;
  display_name!: string;
  group_name!: string;
  min_level!: number; // min level the set comes in
  max_level!: number; // max level the set comes in
  bonuses!: BoostSetBonus[];
}
