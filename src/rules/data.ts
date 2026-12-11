// Generates src/data/*.ts from a game data export (see scripts/export-game-data.sh),
// and writes game_data/icons.json: every icon the generated data refers to, for
// scripts/extract-icons.py to pull out of the game client.
import * as fs from "fs";

import { BoostFlag, BoostsetFlag, PowerType, StrengthFlag } from "./defs.ts";

const root = "game_data";
const powersDir = `${root}/powers`;

console.log(`Load from ${root}.`);

type Json = any;

function readJson(path: string): Json {
  return JSON.parse(fs.readFileSync(path, "utf8"));
}

function listDirs(path: string): string[] {
  return fs
    .readdirSync(path, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

function quote(text: string): string {
  return JSON.stringify(text ?? "");
}

// Game icon references are inconsistent: mixed case, and .png, .tga or no extension.
// Icons are extracted as lowercase .png files, so the data refers to them that way.
function iconStem(icon: string): string {
  return (icon || "").toLowerCase().replace(/\.(png|tga|ico)$/, "");
}

const icons = {
  powers: new Set<string>(),
  archetypes: new Set<string>(),
  enhancements: new Map<string, { icon: string; frame: string }>(),
};

function powerIcon(icon: string): string {
  const stem = iconStem(icon);
  if (!stem) {
    return "";
  }
  icons.powers.add(stem);
  return `${stem}.png`;
}

// The game writes expressions in postfix order, e.g. ["$archetype", "@Class_Blaster", "=="].
// Atlas's requires grammar reads infix, e.g. "$archetype == @Class_Blaster".

const arithmetic: Record<string, number> = { "*": 5, "/": 5, "+": 4, "-": 4 };
const comparisons = new Set(["==", ">", ">=", "<", "<=", "eq"]);
const logical = new Set(["&&", "||"]);
const functions = new Set(["minmax"]);

type Node = { op?: string; args: Node[]; text?: string };

function parsePostfix(tokens: string[]): Node | undefined {
  const stack: Node[] = [];
  for (const token of tokens) {
    if (token in arithmetic || comparisons.has(token) || logical.has(token)) {
      const right = stack.pop()!;
      const left = stack.pop()!;
      stack.push({ op: token, args: [left, right] });
    } else if (functions.has(token)) {
      const args = stack.splice(-3, 3);
      stack.push({ op: token, args });
    } else if (token === "!" || token.endsWith("?") || token.endsWith(">")) {
      stack.push({ op: token, args: [stack.pop()!] });
    } else {
      stack.push({ text: token, args: [] });
    }
  }
  if (stack.length > 1) {
    throw new Error(`Bad expression: ${tokens.join(" ")}`);
  }
  return stack[0];
}

function isBinary(node: Node): boolean {
  return !!node.op && (node.op in arithmetic || comparisons.has(node.op) || logical.has(node.op));
}

function needsParens(parent: string, child: Node, isRight: boolean): boolean {
  if (!isBinary(child)) {
    return false;
  }
  const op = child.op!;
  if (comparisons.has(op) || comparisons.has(parent)) {
    return true;
  }
  if (logical.has(parent)) {
    return op !== parent || isRight;
  }
  if (logical.has(op)) {
    return true;
  }
  // Both arithmetic: standard precedence, and keep right-hand grouping explicit.
  return arithmetic[op] < arithmetic[parent] || (isRight && arithmetic[op] === arithmetic[parent]);
}

function render(node: Node): string {
  if (!node.op) {
    return node.text!;
  }
  const op = node.op;
  if (isBinary(node)) {
    const [left, right] = node.args.map((child, index) => {
      const text = render(child);
      return needsParens(op, child, index === 1) ? `(${text})` : text;
    });
    return op === "eq" ? `${left} eq '${right}'` : `${left} ${op} ${right}`;
  }
  if (op === "!") {
    const [arg] = node.args;
    return isBinary(arg) ? `!(${render(arg)})` : `!${render(arg)}`;
  }
  if (op.endsWith(">")) {
    return `${op}${render(node.args[0])}`;
  }
  return `${op}(${node.args.map(render).join(", ")})`;
}

function infix(tokens: string[] | null | undefined): string {
  const node = parsePostfix(tokens || []);
  return node ? render(node) : "";
}

// The export names enhancement types and set categories differently than atlas's flags.
const boostFlags: Record<string, BoostFlag> = {
  Accuracy: BoostFlag.Enhance_Accuracy,
  Buff_Defense: BoostFlag.Enhance_Defense,
  Buff_ToHit: BoostFlag.Enhance_ToHit_Buffs,
  Confuse: BoostFlag.Enhance_Confuse,
  Damage: BoostFlag.Enhance_Damage,
  Debuff_Defense: BoostFlag.Enhance_Defense_DeBuff,
  Debuff_ToHit: BoostFlag.Enhance_ToHit_DeBuffs,
  EnduranceDiscount: BoostFlag.Reduce_Endurance_Cost,
  Endurance_Drain: BoostFlag.Enhance_Endurance_Modification,
  Fear: BoostFlag.Enhance_Fear,
  Heal: BoostFlag.Enhance_Heal,
  Hold: BoostFlag.Enhance_Hold,
  Immobilize: BoostFlag.Enhance_Immobilization,
  Interrupt: BoostFlag.Reduce_Interrupt_Time,
  Jump: BoostFlag.Enhance_Jump,
  Knockback: BoostFlag.Enhance_KnockBack,
  Range: BoostFlag.Enhance_Range,
  Recharge: BoostFlag.Enhance_Recharge_Speed,
  Recovery: BoostFlag.Enhance_Endurance_Modification,
  Res_Damage: BoostFlag.Enhance_Damage_Resistance,
  Sleep: BoostFlag.Enhance_Sleep,
  Slow: BoostFlag.Enhance_Slow_Movement,
  SpeedFlying: BoostFlag.Enhance_Flying_Speed,
  SpeedRunning: BoostFlag.Enhance_Running_Speed,
  Stun: BoostFlag.Enhance_Disorient,
  Taunt: BoostFlag.Enhance_Threat_Duration,
};
// Origins, incarnate slots and the like aren't enhancement types atlas tracks.
const ignoredBoosts = new Set([
  "Magic",
  "Mutation",
  "Natural",
  "Science",
  "Technology",
  "Hamidon",
  "Intangible",
  "Incarnate_Destiny",
  "Incarnate_Interface",
  "Incarnate_Judgement",
  "Incarnate_Lore",
]);

function boostFlag(names: string[] | null): number {
  return [...new Set(names || [])].reduce((acc, name) => {
    if (ignoredBoosts.has(name)) {
      return acc;
    }
    const flag = boostFlags[name];
    if (flag === undefined) {
      throw new Error(`Unknown enhancement type ${name}`);
    }
    return acc + flag;
  }, 0);
}

interface Enum {
  [key: number | string]: number | string;
}

// "Leaping & Sprints" -> Leaping___Sprints, "Accurate To-Hit Debuff" -> Accurate_To_Hit_Debuff
function toFlag(klass: Enum, names: string[] | null, ignore: string[] = []): number {
  return [...new Set(names || [])].reduce((acc: number, name: string) => {
    if (ignore.includes(name)) {
      return acc;
    }
    const value = klass[name.replace(/[ &-]/g, "_")];
    if (typeof value !== "number") {
      throw new Error(`Unknown flag ${name}`);
    }
    return acc + value;
  }, 0);
}

const powerTypes: Record<string, PowerType> = {
  Auto: PowerType.Auto,
  Click: PowerType.Click,
  GlobalBoost: PowerType.Global_Enhancement,
  Toggle: PowerType.Toggle,
};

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

// Power file names are sanitized versions of the power name, so find files by full_name.
const powerFiles = new Map<string, Json>();
for (const category of listDirs(powersDir)) {
  for (const powerset of listDirs(`${powersDir}/${category}`)) {
    const dir = `${powersDir}/${category}/${powerset}`;
    for (const file of fs.readdirSync(dir)) {
      if (file.endsWith(".json") && file !== "index.json") {
        const data = readJson(`${dir}/${file}`);
        if (data.full_name) {
          powerFiles.set(data.full_name, data);
        }
      }
    }
  }
}

function load_power(power_name: string): string {
  const data = powerFiles.get(power_name);
  if (!data) {
    throw new Error(`No exported power ${power_name}`);
  }
  const full_name = data.full_name.replace(/ /g, "_");

  let requires = infix(data.requires);
  const add_req = add_requires.find((el: Array<string>) => el[0] === full_name);
  if (add_req && !requires) {
    requires = add_req[1];
  }

  const power_type = powerTypes[data.type];
  if (power_type === undefined) {
    throw new Error(`Unknown power type ${data.type} for ${full_name}`);
  }
  const boosts_allowed = boostFlag(data.boosts_allowed);
  const allowed_boostset_cats = toFlag(BoostsetFlag, data.allowed_set_categories);
  const strengths_disallowed = toFlag(StrengthFlag, data.strengths_disallowed, ["EnduranceDiscount"]);
  // The export only records IgnoreStrength on individual effects, not on the power.
  const ignore_strength = false;

  const basePowerArgs = `${power_type}, "${full_name}", ${quote(data.display_name)}, "${powerIcon(data.icon)}", ${quote(requires)}, ${data.auto_issue}, ${data.available_level}, ${data.accuracy}, ${data.range}, ${data.activation_time}, ${data.recharge_time}, ${data.endurance_cost}, ${boosts_allowed}, ${allowed_boostset_cats}, ${ignore_strength}, ${strengths_disallowed}`;

  switch (data.effect_area) {
    case "Chain":
      // The export has no chain forks or chain-into power.
      return `new ChainPower(${quote(infix(data.chain_target_expression))}, ${data.chain_delay ?? 0}, ${quote(infix(data.chain_eff_expression))}, [], "null", false, ${basePowerArgs})`;
    case "Cone":
      return `new ConePower(${data.arc}, ${basePowerArgs})`;
    case "Sphere":
    case "Location":
    case "Volume":
    case "Map":
      return `new AreaPower("${data.max_targets_hit || ""}", ${data.radius}, ${basePowerArgs})`;
    case "SingleTarget":
    case "Touch":
      return `new SingleTargetPower(${basePowerArgs})`;
    default:
      throw new Error(`Don't know how to classify ${full_name} with ${data.effect_area} effect area`);
  }
}

const merge_powersets = [
  // if this powerset                       then add these powers too
  ["Arachnos_Soldiers.Bane_Spider_Soldier", "Arachnos_Soldiers.Arachnos_Soldier"],
  ["Arachnos_Soldiers.Crab_Spider_Soldier", "Arachnos_Soldiers.Arachnos_Soldier"],
  ["Training_Gadgets.Bane_Spider_Training", "Training_Gadgets.Training_and_Gadgets"],
  ["Training_Gadgets.Crab_Spider_Training", "Training_Gadgets.Training_and_Gadgets"],
  ["Widow_Training.Fortunata_Training", "Widow_Training.Widow_Training"],
  ["Widow_Training.Night_Widow_Training", "Widow_Training.Widow_Training"],
  ["Teamwork.Fortunata_Teamwork", "Teamwork.Teamwork"],
  ["Teamwork.Widow_Teamwork", "Teamwork.Teamwork"],
];

function powersetIndex(category: string, powerset: string): Json {
  return readJson(`${powersDir}/${category}/${powerset}/index.json`);
}

function load_powerset(category: string, powerset: string, klass: string): string {
  const index = powersetIndex(category, powerset);
  // Powersets are named by display name, e.g. Epic.Arctic_Mastery is "Epic.Ice_Mastery".
  const fullname = `${index.key.split(".")[0]}.${index.display_name}`.replace(/ /g, "_");
  let powers = index.powers.map(load_power);
  const merge = merge_powersets.find((el: Array<string>) => el[0] === fullname);
  if (merge) {
    const [baseCategory, basePowerset] = merge[1].toLowerCase().split(".");
    powers = [...powersetIndex(baseCategory, basePowerset).powers.map(load_power), ...powers];
  }
  const list = `[\n      ${powers.join(",\n      ")}\n    ]`;
  return `new ${klass}("${powerset}", "${fullname}", ${quote(index.display_name)}, ${list})`;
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

function load_category(category: string, klass: string): string[] {
  category = category.toLowerCase();
  return listDirs(`${powersDir}/${category}`)
    .filter((powerset: string) => !skip_powersets.includes(`${category}.${powerset}`))
    .map((powerset: string) => load_powerset(category, powerset, klass));
}

function archetypeIcon(icon: string): string {
  const stem = iconStem(icon);
  icons.archetypes.add(stem);
  return `${stem}.png`;
}

function archetype(file: string): string {
  const { name, display_name, icon, primary_category, secondary_category } = readJson(`${root}/tables/${file}`);
  const primary = load_category(primary_category, "PrimaryPowerSet");
  const secondary = load_category(secondary_category, "SecondaryPowerSet");
  const at = name.replace(/^Class_/, "").toLowerCase();
  const list = `[\n    ${[...primary, ...secondary].join(",\n    ")},\n    ...applicable(epics, "${at}"),\n    ...pools\n  ]`;
  return `new Archetype("${at}", ${quote(display_name)}, "${archetypeIcon(icon)}", ${list})`;
}

// Player archetypes have villain_rank 0; the tables also hold every NPC class.
function playerArchetypes(): string[] {
  return fs
    .readdirSync(`${root}/tables`)
    .filter((file) => file.endsWith(".json") && !file.startsWith("_"))
    .filter((file) => readJson(`${root}/tables/${file}`).villain_rank === 0)
    .sort();
}

function epics(): string {
  return `const epics = [\n  ${load_category("epic", "EpicPowerSet").join(",\n  ")},\n];`;
}

function pools(): string {
  return `const pools = [\n  ${load_category("pool", "PoolPowerSet").join(",\n  ")},\n];`;
}

function archetypes(): string {
  return `const archetypes = [\n  ${playerArchetypes().map(archetype).join(",\n  ")}\n];`;
}

function ruleset(): string {
  const { revision } = readJson(`${root}/source.json`);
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

${epics()}
${pools()}
${archetypes()}
${ruleset()}
`,
);

// Enhancements

// Which frame the game draws behind an enhancement's icon. Set pieces take their set's
// rarity; attuned pieces (including every superior) use the attuned frame of that rarity.
const setFrames: Record<string, [string, string]> = {
  // rarity:          [crafted frame,  attuned frame]
  ECUncommon: ["e_orgin_uncommon", "e_orgin_uncommonattune"],
  ECRare: ["e_orgin_rare", "e_origin_attune"],
  ECVeryRare: ["e_orgin_superior", "e_origin_superiorattune"],
  ECPvP: ["e_orgin_pvp", "e_orgin_pvpattune"],
  ECATO: ["e_origin_attune", "e_origin_attune"],
  ECWinter: ["e_origin_attune", "e_origin_attune"],
  ECUniversalDamage: ["e_origin_attune", "e_origin_attune"],
  ECSATO: ["e_origin_superiorattune", "e_origin_superiorattune"],
  ECSWinter: ["e_origin_superiorattune", "e_origin_superiorattune"],
};

const familyFrames: Record<string, string> = {
  crafted: "e_orgin_invention",
  hamidon: "e_orgin_uber",
  synthetic: "e_orgin_uber",
  titan: "e_orgin_uber",
  hydra: "e_orgin_uber",
  dsync: "e_orgin_uber",
  yins: "e_orgin_uber",
  generic: "e_orgin_generic",
  magic: "e_orgin_magic",
  mutation: "e_orgin_mutant",
  natural: "e_orgin_natural",
  science: "e_orgin_scientific",
  technology: "e_orgin_tech",
};

// boost directory name -> set rarity
const setRarity = new Map<string, string>();
for (const set of readJson(`${powersDir}/boostsets.json`)) {
  for (const list of set.boostlists || []) {
    for (const boost of list.boosts) {
      setRarity.set(boost.split(".")[1].toLowerCase(), set.rarity);
    }
  }
}

function enhancementIcon(name: string, icon: string, attuned: boolean): string {
  const rarity = setRarity.get(name);
  let frame: string | undefined;
  if (rarity) {
    const frames = setFrames[rarity];
    if (!frames) {
      throw new Error(`Unknown set rarity ${rarity} for ${name}`);
    }
    frame = frames[attuned ? 1 : 0];
  } else {
    frame = familyFrames[name.split("_")[0]];
  }
  if (!frame) {
    throw new Error(`No frame for enhancement ${name}`);
  }
  const stem = iconStem(icon).replace(/^e_icon_/, "");
  const file = `${stem}_${frame.replace(/^e_ori?gin_/, "")}.png`;
  icons.enhancements.set(file, { icon: iconStem(icon), frame });
  return file;
}

function enhancement(dir: string): string {
  const data = readJson(`${powersDir}/boosts/${dir}/${dir}.json`);
  if (!data.boosts_allowed?.length) {
    return "";
  }
  const name = dir;
  const attuned = name.startsWith("attuned_") || name.startsWith("superior_");
  // The export doesn't include whether a piece can be boosted; crafted set pieces mostly can.
  const boostable = name.startsWith("crafted_");
  const icon = enhancementIcon(name, data.icon, attuned);
  return `new Enhancement("${name}", ${quote(data.display_name)}, ${quote(data.display_help)}, "${icon}", ${attuned}, ${boostable}, ${quote(infix(data.slot_requires))})`;
}

function enhancements(): string {
  const enhs = listDirs(`${powersDir}/boosts`)
    .map(enhancement)
    .filter((x) => !!x);
  return `export const enhancements: Array<Enhancement> = [\n  ${enhs.join(",\n  ")}\n];`;
}

fs.writeFileSync(
  `src/data/enhancements.ts`,
  `\
import { Enhancement } from "../rules";
${enhancements()}
`,
);

fs.writeFileSync(
  `${root}/icons.json`,
  JSON.stringify(
    {
      powers: [...icons.powers].sort(),
      archetypes: [...icons.archetypes].sort(),
      enhancements: Object.fromEntries([...icons.enhancements.entries()].sort()),
    },
    null,
    2,
  ),
);

console.log(
  `Wrote src/data. Icons: ${icons.powers.size} powers, ${icons.archetypes.size} archetypes, ${icons.enhancements.size} enhancements.`,
);
