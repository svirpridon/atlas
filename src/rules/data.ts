import * as fs from "fs";

import { BoostFlag, BoostsetFlag, PowerType, StrengthFlag } from "./defs.ts";

const path = "../../city_of_data";
const ignoreFlags = ["Magic_Boost", "Mutation_Boost", "Natural_Boost", "Science_Boost", "Technology_Boost"];

console.log(`Load from ${path}.`);

function toPath(name: string): string {
  return name.toLowerCase().replace(/[.]/g, "/");
}

interface Enum {
  [key: number | string]: number | string;
}

function toEnum(klass: Enum, name: string): number {
  name = name.replace(/[ &-]/g, "_");
  if (ignoreFlags.indexOf(name) >= 0) {
    return 0;
  }
  const value = klass[name as keyof typeof klass];
  if (typeof value === "number") {
    return value;
  } else {
    throw new Error(`${klass}[${name}] expected to be numeric but was ${value}`);
  }
}

function toFlag(klass: Enum, names: string[]): number {
  return names.reduce((acc: number, cur: string) => acc + toEnum(klass, cur), 0);
}

const add_requires = [
  // This power here                                gets this new requierments
  ["Arachnos_Soldiers.Bane_Spider_Soldier.BS_Bash", "!Training_Gadgets.Crab_Spider_Training"],
  ["Arachnos_Soldiers.Crab_Spider_Soldier.Channelgun", "!Training_Gadgets.Bane_Spider_Training"],
  ["Training_Gadgets.Bane_Spider_Training.Bane_Spider_Armor", "!Arachnos_Soldiers.Crab_Spider_Soldier"],
  ["Training_Gadgets.Crab_Spider_Training.Crab_Spider_Armor", "!Arachnos_Soldiers.Bane_Spider_Soldier"],
  ["Widow_Training.Fortunata_Training.FRT_Mental_Blast", "!Teamwork.Widow_Teamwork"],
  ["Widow_Training.Night_Widow_Training.NW_Mental_Blast", "!Teamwork.Fortunata_Teamwork"],
  ["Teamwork.Fortunata_Teamwork.Fate_Sealed", "!Widow_Training.Night_Widow_Training"],
  ["Teamwork.Widow_Teamwork.Pain_Tolerance", "!Widow_Training.Fortunata_Training"],
];

async function load_power(power: string): Promise<string> {
  const data = await import(`${path}/powers/${power}.json`);
  let { full_name, requires, boosts_allowed, allowed_boostset_cats, strengths_disallowed } = data;

  full_name = full_name.replace(/ /g, "_");
  const power_type = toEnum(PowerType, data.type);

  // Add requirements from the widow/solider sets above so that selections work properly
  const add_req = add_requires.find((el: Array<string>) => el[0] === full_name);
  if (add_req && !requires) {
    requires = add_req[1];
  }

  boosts_allowed = toFlag(BoostFlag, boosts_allowed);
  allowed_boostset_cats = toFlag(BoostsetFlag, allowed_boostset_cats);
  strengths_disallowed = toFlag(StrengthFlag, strengths_disallowed);

  const basePowerArgs = `${power_type}, "${full_name}", "${data.display_name}", "${data.icon}", "${requires}", ${data.auto_issue}, ${data.available_level}, ${data.accuracy}, ${data.range}, ${data.activation_time}, ${data.recharge_time}, ${data.endurance_cost}, ${boosts_allowed}, ${allowed_boostset_cats}, ${data.ignore_strength}, ${strengths_disallowed}`;

  if (data.chain_delay > 0 || data.chain_forks.length > 0) {
    // Needs work here
    return `new ChainPower("${data.chain_target_expr}", ${data.chain_delay}, "${data.chain_effect_expr}", ${JSON.stringify(data.chain_forks)}, "${data.chain_into_power_name}", ${data.chain_into_optional}, ${basePowerArgs})`;
  } else if (data.effect_area === "Cone") {
    return `new ConePower(${data.arc}, ${basePowerArgs})`;
  } else if (data.effect_area === "AoE") {
    return `new AreaPower("${data.max_targets_expression}", ${data.radius}, ${basePowerArgs})`;
  } else if (data.effect_area === "Location") {
    // Should this be specialized to handle the summoned pseudopet?
    return `new AreaPower("${data.max_targets_expression}", ${data.radius}, ${basePowerArgs})`;
  } else if (data.effect_area === "SingleTarget") {
    return `new SingleTargetPower(${basePowerArgs})`;
  } else {
    console.log(`Don't know how to classify power: ${data.name} / ${full_name} with ${data.effect_area} effect area`);
    throw new Error("Failed to classify power");
  }
}

const merge_powersets = [
  // if this powerset                       then add these powers too
  ["Arachnos_Soldiers.Bane_Spider_Soldier", "arachnos_soldiers/arachnos_soldier"],
  ["Arachnos_Soldiers.Crab_Spider_Soldier", "arachnos_soldiers/arachnos_soldier"],
  ["Training_Gadgets.Bane_Spider_Training", "training_gadgets/training_and_gadgets"],
  ["Training_Gadgets.Crab_Spider_Training", "training_gadgets/training_and_gadgets"],
  ["Widow_Training.Fortunata_Training", "widow_training/widow_training"],
  ["Widow_Training.Night_Widow_Training", "widow_training/widow_training"],
  ["Teamwork.Fortunata_Teamwork", "teamwork/teamwork"],
  ["Teamwork.Widow_Teamwork", "teamwork/teamwork"],
];

async function load_powerset(powerset: string, klass: string): Promise<string> {
  const { name, display_name, display_fullname, power_names } = await import(`${path}/powers/${powerset}/index.json`);
  const fullname = display_fullname.replace(/ /g, "_");
  let powers = await Promise.all(power_names.map(async (power: string) => await load_power(toPath(power))));
  const merge = merge_powersets.find((el: Array<string>) => el[0] === fullname);
  if (merge) {
    const base_powerset = await import(`${path}/powers/${merge[1]}/index.json`);
    const base_powers = await Promise.all(
      base_powerset.power_names.map(async (power: string) => await load_power(toPath(power))),
    );
    powers = [...base_powers, ...powers];
  }
  const list = `[\n      ${powers.join(",\n      ")}\n    ]`;
  return `new ${klass}("${name.toLowerCase()}", "${fullname}", "${display_name}", ${list})`;
}

const skip_powersets = [
  "pool.fitness",
  "pool.gadgetry",
  "pool.utility_belt",
  "arachnos_soldiers.arachnos_soldier",
  "training_gadgets.training_and_gadgets",
  "widow_training.widow_training",
  "teamwork.teamwork",
];

async function load_category(category: string, klass: string): Promise<string[]> {
  const { powerset_names } = await import(`${path}/powers/${category}/index.json`);
  const powersets = await Promise.all(
    powerset_names
      .filter((powerset: string) => !skip_powersets.includes(powerset))
      .map(async function (powerset: string): Promise<string> {
        return await load_powerset(toPath(powerset), klass);
      }),
  );
  return powersets;
}

async function archetype(at: string): Promise<string> {
  const { name, display_name, icon, primary_category, secondary_category } = await import(
    `${path}/archetypes/${at}.json`
  );
  const primary = await load_category(toPath(primary_category), "PrimaryPowerSet");
  const secondary = await load_category(toPath(secondary_category), "SecondaryPowerSet");
  const powersets = [...primary, ...secondary];
  const list = `[\n    ${powersets.join(",\n    ")},\n    ...applicable(epics, "${name}"),\n    ...pools\n  ]`;
  return `new Archetype("${name.toLowerCase()}", "${display_name}", "${icon}", ${list})`;
}

async function epics(): Promise<string> {
  const powersets = await load_category("epic", "EpicPowerSet");
  const list = `[\n  ${powersets.join(",\n  ")},\n]`;
  return `const epics = ${list};`;
}

async function pools(): Promise<string> {
  const powersets = await load_category("pool", "PoolPowerSet");
  const list = `[\n  ${powersets.join(",\n  ")},\n]`;
  return `const pools = ${list};`;
}

async function archetypes(): Promise<string> {
  const { player_archetypes } = await import(`${path}/archetypes/index.json`);
  const ats = await Promise.all(player_archetypes.map(async (at: string) => await archetype(at)));
  return `const archetypes = [\n  ${ats.join(",\n  ")}\n];`;
}

async function ruleset(): Promise<string> {
  const { revision } = await import(`${path}/index.json`);
  return `export const ruleset = new Ruleset("${revision}", archetypes, enhancements);`;
}

fs.writeFileSync(
  `src/data/index.ts`,
  `\
import {
  Archetype,
  AreaPower,
  ChainPower,
  ConePower,
  EpicPowerSet,
  PoolPowerSet,
  Power,
  PrimaryPowerSet,
  Ruleset,
  SecondaryPowerSet,
  SingleTargetPower,
  isAvailableFor,
} from "../rules";
import { enhancements } from "./enhancements";

function applicable(powersets: EpicPowerSet[], archetype: string): EpicPowerSet[] {
  const isAvailable = isAvailableFor(archetype, [], []);
  return powersets.filter(
    (powerset: EpicPowerSet) => powerset._powers.some((power: Power) => isAvailable(power))
  );
}

${await epics()}
${await pools()}
${await archetypes()}
${await ruleset()}
`,
);

// Enhancements loaded below

async function enhancement(enh: string): Promise<string> {
  const dir = toPath(enh.split(".").at(-1)!);
  const {
    name,
    display_name,
    display_help,
    icon, // Only use this if it isn't a boostset, otherwise we can pull
    // the icon out of the boostset because it is identical across
    // all members of the set
    boosts_allowed,
    boost_info,
  } = await import(`${path}/powers/boosts/${dir}/${dir}.json`);
  const {
    attuned,
    boostable,
    // boostset_name, // Needs to be processed into a lookup? - to _ at least.
    slot_requires,
  } = boost_info;

  // ${JSON.stringify(display_help)}
  if (boosts_allowed.length > 0) {
    return `new Enhancement("${name.toLowerCase()}", "${display_name}", "${display_help.replaceAll('"', '\\"')}", "${icon}", ${attuned}, ${boostable}, "${slot_requires}")`;
  } else {
    return "";
  }
}

async function enhancements(): Promise<string> {
  const { powerset_names } = await import(`${path}/powers/boosts/index.json`);
  const enhs = (await Promise.all(powerset_names.map(async (enh: string) => await enhancement(enh)))).filter(
    (x) => !!x,
  );
  return `export const enhancements: Array<Enhancement> = [\n  ${enhs.join(",\n  ")}\n];`;
}

fs.writeFileSync(
  `src/data/enhancements.ts`,
  `\
import { Enhancement } from "../rules";
${await enhancements()}
`,
);
