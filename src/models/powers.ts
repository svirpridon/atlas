import { Serde, load } from "./utils.ts";

class Template extends Serde {
  attribs!: string[]; // [RechargeTime]
  type!: string; // Magnitude
  application_type!: string; // OnTick
  aspect!: string; // Strength
  target!: string; // Slef
  table!: string; // Melee_Boosts_33
  scale!: number; // 0.4375
  duration!: string; // "10.25 seconds" :facepalm:
  magnitude!: number; // 1.0 (default?)
  delay!: number; // 0.0 (default?)
  // mag and delay _expressions
  // tick_chance, tick_mag_multiplier, tick_mag_additive
  // stack!: string; // Replace
  // stack_limit!: number; // 2
  // stack_key!: string | null; // null
  flags!: string[];

  constructor(data?: Template) {
    super();
    if (data) {
      this.deserialize(data);
    }
  }
}

class Effect extends Serde {
  // power -> effects parent class
  // tags!: any[];
  chance!: number;
  ppm!: number;
  radius_inner!: number;
  radius_outer!: number;
  // requires_expression -- only keep "target>enttype eq 'critter'" and drop pvp data
  flags!: any[];
  eval_flags!: number;
  child_effects!: Effect[];
  templates!: Template[];

  constructor(data?: Effect) {
    super();
    if (data) {
      data.child_effects = data.child_effects.map((entry) => new Effect(entry));
      data.templates = data.templates.map((entry) => new Template(entry));
      this.deserialize(data);
    }
  }
}

class PowerBase extends Serde {
  name!: string;
  full_name!: string;
  type!: string; // Click, Toggle, Enhancement
  display_name!: string;
  display_help!: string;
  display_short_help!: string;
  icon!: string;
  requires!: string;
  effects!: Effect[];

  constructor(data?: Power) {
    super();
    if (data) {
      const effects = data.effects.map((entry) => new Effect(entry));
      this.deserialize({ ...data, effects: effects });
    }
  }
}

class Power extends PowerBase {
  category!: string;
  auto_issue!: boolean;
  available_level!: number;
  accuracy!: number;
  effect_area!: string; // SingleTarget, ...
  range!: number;
  range_secondary!: number; // look at axe
  activation_time!: number;
  interrupt_time!: number;
  recharge_time!: number;
  endurance_cost!: number;

  boosts_allowed!: string[];
  allowed_boostset_cats!: string[];
  exclusion_groups!: string[]; // need to load these
  ignore_strength!: boolean; // ignore all? boosts
  strengths_disallowed!: string[]; // boosts that don't work on this power
  max_boosts!: number;

  constructor(data?: Power) {
    super(data);
    if (data) {
      this.deserialize(data);
    }
  }

  public valid_for(tag: string): boolean {
    return this.requires.toLowerCase().includes(tag);
  }

  static fromIntermediate(data: Power): Power {
    switch (data.effect_area) {
      case "SingleTarget":
        return new SingleTargetPower(data as SingleTargetPower);
      case "Cone":
        return new ConePower(data as ConePower);
      case "AoE":
        return new AreaPower(data as AreaPower);
      case "Location":
        return new LocationPower(data as LocationPower);
      case "Chain":
        return new ChainPower(data as ChainPower);
      default:
        console.log(`Can't load power of type ${data.effect_area}`);
        console.log(JSON.stringify(data));
        throw new Error(`Can't load power of type ${data.effect_area}`);
    }
  }

  static fromCityOfData(path: string, name: string, category: string): Power {
    return Power.fromIntermediate({ ...load(`${path}/${name}.json`), category: category } as Power);
  }
}

class SingleTargetPower extends Power {}

class MultiTargetPower extends Power {
  max_targets_expression!: string;
  radius!: number;

  constructor(data?: MultiTargetPower) {
    super(data);
    if (data) {
      this.deserialize(data);
    }
  }
}

class ConePower extends MultiTargetPower {
  arc!: number;

  constructor(data?: ConePower) {
    super(data);
    if (data) {
      this.deserialize(data);
    }
  }
}

class AreaPower extends MultiTargetPower {}

class LocationPower extends MultiTargetPower {
  // radius for the entity it creates?
  //
  // Is this just an AreaPower that does
  // a special lookup to the summoned
  // entity to find the radius and damage
  // it does, instead of it being directly
  // listed?
}

class ChainPower extends Power {
  chain_target_expr!: string;
  chain_delay!: number;
  chain_effect_expr!: string;
  chain_forks!: number[]; // ??
  chain_into_power_name!: any; // ??
  chain_into_optional!: any; // ?

  constructor(data?: ChainPower) {
    super(data);
    if (data) {
      this.deserialize(data);
    }
  }
}

export { Power, PowerBase };
