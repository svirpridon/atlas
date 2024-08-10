import * as fs from "fs";

import { BoostFlag, BoostsetFlag, StrengthFlag } from "./defs.ts";

const path = "../../city_of_data";

console.log(`Load from ${path}.`);

function toPath(name: string): string {
  return name.toLowerCase().replace(/[.]/g, "/");
}

type EnumType = typeof BoostFlag | typeof BoostsetFlag | typeof StrengthFlag;

function toEnum(name: string): string {
  return name.replace(/ /g, "_").replace(/&/g, "_");
}

function toFlag(klass: EnumType, names: string[]): number {
  return names.reduce((acc: number, cur: string) => acc + klass[toEnum(cur) as keyof typeof klass], 0);
}

// these should be static functions on the classes themselves and we can do the filesystem ninja and provide
// the full path to the json that gets loaded by the class, plus any extra arguments like powers for powerset
// or powersets for archetype.
async function load_power(power: string): Promise<string> {
  const {
    type,
    name,
    full_name,
    display_name,
    icon,
    requires,
    auto_issue,
    available_level,
    accuracy,
    range,
    activation_time,
    recharge_time,
    endurance_cost,
    boosts_allowed,
    allowed_boostset_cats,
    ignore_strength,
    strengths_disallowed,
    max_targets_expression,
    radius,
    arc,
    chain_target_expr,
    chain_delay,
    chain_effect_expr,
    chain_forks,
    chain_into_power_name,
    chain_into_optional,
  } = await import(`${path}/powers/${power}.json`);

  const basePowerArgs = `"${type}", "${name.toLowerCase()}", "${full_name}", "${display_name}", "${icon}", "${requires}", ${auto_issue}, ${available_level}, ${accuracy}, ${range}, ${activation_time}, ${recharge_time}, ${endurance_cost}, ${toFlag(BoostFlag, boosts_allowed)}, ${toFlag(BoostsetFlag, allowed_boostset_cats)}, ${ignore_strength}, ${toFlag(StrengthFlag, strengths_disallowed)}`;

  if (chain_delay > 0) {
    // Needs work here
    return `["${name.toLowerCase()}", new ChainPower("${chain_target_expr}", ${chain_delay}, "${chain_effect_expr}", ${JSON.stringify(chain_forks)}, "${chain_into_power_name}", ${chain_into_optional}, ${basePowerArgs})]`;
  } else if (arc > 0) {
    return `["${name.toLowerCase()}", new ConePower(${arc}, ${basePowerArgs})]`;
  } else if (radius > 0) {
    return `["${name.toLowerCase()}", new MultiTargetPower("${max_targets_expression}", ${radius}, ${basePowerArgs})]`;
  } else {
    return `["${name.toLowerCase()}", new SingleTargetPower(${basePowerArgs})]`;
  }
  // AreaPower
  // LocationPower
}

async function load_powerset(powerset: string, klass: string): Promise<string> {
  const { name, display_name, display_fullname, power_names } = await import(`${path}/powers/${powerset}/index.json`);
  const powers = await Promise.all(power_names.map(async (power: string) => await load_power(toPath(power))));
  const powermap = `new Map<string, Power>([\n      ${powers.join(",\n      ")}\n    ])`;
  return `["${name.toLowerCase()}", new ${klass}("${name}", "${display_fullname}", "${display_name}", ${powermap})]`;
}

async function load_category(category: string, klass: string): Promise<string[]> {
  const { powerset_names } = await import(`${path}/powers/${category}/index.json`);
  return await Promise.all(
    powerset_names.map(async function (powerset: string): Promise<string> {
      return await load_powerset(toPath(powerset), klass);
    }),
  );
}

async function archetype(at: string): Promise<string> {
  const { name, display_name, icon, primary_category, secondary_category } = await import(
    `${path}/archetypes/${at}.json`
  );
  const primary = await load_category(toPath(primary_category), "PrimaryPowerSet");
  const secondary = await load_category(toPath(secondary_category), "SecondaryPowerSet");
  const powersets = [...primary, ...secondary];
  const map = `new Map<string, PowerSet>([\n    ${powersets.join(",\n    ")}\n  ])`;
  return `new Archetype("${name.toLowerCase()}", "${display_name}", "${icon}", ${map})`;
}

async function archetypes(): Promise<string> {
  const { player_archetypes } = await import(`${path}/archetypes/index.json`);
  const ats = await Promise.all(player_archetypes.map(async (at: string) => `["${at}", ${await archetype(at)}]`));
  return `const archetypes = new Map<string, Archetype>([\n  ${ats.join(",\n  ")}\n]);`;
}

async function ruleset(): Promise<string> {
  const { revision } = await import(`${path}/index.json`);
  return `export const ruleset = new Ruleset("${revision}", archetypes, undefined);`;
}

fs.writeFileSync(
  `src/data/index.ts`,
  `\
import {
  Archetype,
  ChainPower,
  ConePower,
  MultiTargetPower,
  Power,
  PowerSet,
  PrimaryPowerSet,
  Ruleset,
  SecondaryPowerSet,
  SingleTargetPower
} from "../rules";
${await archetypes()}
${await ruleset()}
`,
);
