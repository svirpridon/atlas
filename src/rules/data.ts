// Generates src/data/*.ts from a game data export (see scripts/export-game-data.sh),
// and writes game_data/icons.json: every icon the generated data refers to, for
// scripts/extract-icons.py to pull out of the game client.
import * as fs from "fs";

import { BoostsetFlag, PowerType, StrengthFlag } from "./defs.ts";
import { boostTypeFlags } from "./enhancements.ts";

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
  enhancements: new Map<string, { icon: string; frame: string; pog?: string }>(),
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
const boostFlags = boostTypeFlags;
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

// Damage tables (e.g. Melee_Damage) are per archetype, so powers record the table
// name and scale, and the archetype carries the table's value.
const damageTable = /^(Melee|Ranged)_(Damage|InherentDamage|TempDamage)$/;

// The game looks tables up ignoring case, and powers don't always match the archetypes'
// spelling (Judgement's "Ranged_Tempdamage" is "Ranged_TempDamage"). Powers refer to them by
// the archetypes' spelling, so the lookup finds them.
const tableNames = new Map(
  Object.keys(readJson(`${root}/tables/brute.json`).named_tables).map((name) => [name.toLowerCase(), name]),
);
function tableName(table: string): string {
  return tableNames.get((table ?? "").toLowerCase()) ?? table;
}
const critterOnly = JSON.stringify(["enttype", "target>", "critter", "eq"]);
// "A foe, other than the caster, while the caster isn't held, stunned, asleep or afraid":
// Lightning Field's and Lightning Clap's damage. A planned character isn't mezzed.
const foeWhileFree = JSON.stringify(
  (
    "enttype target> critter eq entref source> entref target> eq ! && cur.kHeld source> 0 > " +
    "cur.kStun source> 0 > || cur.kSleep source> 0 > || cur.kTerrorized source> 0 > || ! &&"
  ).split(" "),
);

// An effect that always happens in PvE: no PvP-only, chance or conditional effects.
function alwaysInPvE(effect: Json): boolean {
  if (effect.requires_pv === "PVP_ONLY" || effect.is_pvp === "PVP_ONLY") {
    return false;
  }
  if (effect.chance < 1 || effect.ppm > 0 || effect.requires_default === "UNSATISFIED") {
    return false;
  }
  const requires = effect.requires_expression || [];
  const expression = JSON.stringify(requires);
  return requires.length === 0 || expression === critterOnly || expression === foeWhileFree;
}

// Area toggles that also hit the caster (Hybrid's Embodiments) split their effects: one for
// the caster itself (target is the source), the rest once per foe in range. The caster's own
// part always happens; the per-foe part needs foes and is left out.
const onCaster = JSON.stringify(["entref", "target>", "entref", "source>", "eq"]);
const onOthers = JSON.stringify(["entref", "target>", "entref", "source>", "eq", "!"]);

function seconds(duration: string): number {
  return parseFloat(duration) || 0;
}

// How many times a damage effect lands, on average: once, or for one over time, a tick each
// period. Ticks can each have a chance; with CancelOnMiss the effect stops at the first miss,
// so the k-th tick lands with chance p^k (Lunge's poison: 0.8 + 0.8² + ... + 0.8⁷ = 3.16).
function expectedTicks(t: Json): number {
  const count = t.application_period > 0 ? Math.floor(seconds(t.duration) / t.application_period) + 1 : 1;
  const p = t.tick_chance ?? 1;
  if (p >= 1) {
    return count;
  }
  if ((t.flags || []).includes("CancelOnMiss")) {
    let expected = 0;
    for (let k = 1; k <= count; k++) {
      expected += p ** k;
    }
    return expected;
  }
  return count * p;
}

// [damage type, table, scale, enhanceable] for each damage a power always does to a foe.
// Expression templates work out their magnitude with a formula, usually the standard value
// (table times scale, "@StdResult") adjusted for something: Boxing's +15% for each of Kick
// and Cross Punch owned. This gives the formula's factor on the standard value for a
// character at full health that owns no other powers, or `unknown` for formulas that depend
// on what can't be known ahead (distance, the target's state, tokens): damage takes the
// standard value (1), the character's own buffs leave the effect out (null). Null for
// Magnitude templates' "no formula" and for formulas without @StdResult, which aren't
// scaled values.
function expressionFactor(t: Json, unknown: number | null = 1): number | null {
  const tokens: string[] = t.magnitude_expression || [];
  if (t.type !== "Expression" || !tokens.includes("@StdResult")) {
    return null;
  }
  const stack: number[] = [];
  const binary: Record<string, (a: number, b: number) => number> = {
    "+": (a, b) => a + b,
    "-": (a, b) => a - b,
    "*": (a, b) => a * b,
    "/": (a, b) => (b ? a / b : 0),
  };
  for (const token of tokens) {
    if (token === "@StdResult") {
      stack.push(1);
    } else if (/^-?(\d+\.?\d*|\.\d+)$/.test(token)) {
      stack.push(parseFloat(token));
    } else if (binary[token] && stack.length >= 2) {
      const b = stack.pop()!;
      const a = stack.pop()!;
      stack.push(binary[token](a, b));
    } else if (token === "minmax" && stack.length >= 3) {
      const max = stack.pop()!;
      const min = stack.pop()!;
      stack.push(Math.min(max, Math.max(min, stack.pop()!)));
    } else if (/^[A-Z][A-Za-z_]*\.[A-Za-z_]+\.[A-Za-z0-9_]+$/.test(token)) {
      stack.push(NaN); // a power's name, for the ownership test that follows
    } else if (token === "source.ownPowerNum?" || token === "source.ownPower?") {
      stack.pop();
      stack.push(0);
    } else if (token === "kHitPoints%") {
      stack.push(NaN); // the attribute, read by "source>" next
    } else if (token === "source>" && Number.isNaN(stack.at(-1))) {
      stack.pop();
      stack.push(100); // at full health
    } else {
      return unknown;
    }
  }
  return stack.length === 1 && Number.isFinite(stack[0]) ? stack[0] : unknown;
}

// Some attacks (Ion Judgement) spell out the to-hit check that every attack's damage needs.
const onHit = JSON.stringify(["@ToHitRoll", "@ToHit", "<"]);

function powerDamage(effects: Json[]): string[] {
  const damage: string[] = [];
  for (const effect of effects || []) {
    const hitOnly = JSON.stringify(effect.requires_expression) === onHit;
    if (!alwaysInPvE(hitOnly ? { ...effect, requires_expression: [] } : effect)) {
      continue;
    }
    damage.push(...powerDamage(effect.child_effects));
    for (const t of effect.templates || []) {
      const table = tableName(t.table);
      const factor = expressionFactor(t) ?? (t.type === "Magnitude" ? 1 : null);
      if (!factor || t.target === "Self" || !damageTable.test(table)) {
        continue;
      }
      const ticks = expectedTicks(t);
      for (const attrib of t.attribs) {
        if (attrib.endsWith("_Dmg") && attrib !== "Heal_Dmg") {
          const type = attrib.replace(/_Dmg$/, "").replace(/_/g, " ");
          const enhanceable = !(t.flags || []).includes("IgnoreStrength");
          damage.push(
            `[${quote(type)}, "${table}", ${+(t.scale * t.magnitude * ticks * factor).toFixed(4)}, ${enhanceable}]`,
          );
        }
      }
    }
  }
  return damage;
}

// What a power does to the character itself: [stat, table, scale, enhancement type, seconds].
// The stat is a set bonus's ("Defense (Melee)"), the enhancement type the one that makes it
// stronger ("" when nothing does), and seconds how long a click's effect lasts (0 for a toggle
// or auto power, while it runs). Effects that only sometimes apply (procs, conditions, formulas)
// are left out.
// The most foes a power affects at once: 1 for one target, its cap for an area (10 where
// the game gives none).
function targetCap(data: Json): number {
  if (data.effect_area === "SingleTarget" || data.effect_area === "Touch") {
    return 1;
  }
  return parseInt(data.max_targets_hit) || 10;
}

// Stacking that lets each foe hit add its own copy of a buff on the caster.
const perHitStacking = new Set(["Stack", "StackThenIgnore", "RefreshToCount"]);

function selfEffects(data: Json): string[] {
  const selfAffected = (data.targets_affected || []).some((t: string) => t === "Self" || t === "Caster");
  // Attacks that also buff the caster (Consume Psyche, Energy Drain) apply the buff once for
  // each foe they hit, unless it replaces itself.
  const hitsFoes = !selfAffected && (data.targets_affected || []).includes("Foe");
  const allowed: string[] = data.boosts_allowed || [];
  const lasting = data.type === "Click";
  const result: string[] = [];
  // Effects nest: Psionic Shield wraps its resistances in PvE-only and PvP-only children.
  // Crash effects are skipped, children included.
  // Each with whether it comes once per foe (Hybrid Melee's per-foe parts).
  const effects: Array<{ effect: Json; perFoe: boolean }> = [];
  const collect = (list: Json[], perFoe: boolean) => {
    for (const effect of list || []) {
      // A crash (Overload's -Recovery, Conduit of Pain's -Damage) comes when the buff ends,
      // never alongside it.
      if ((effect.tags || []).includes("Crash")) {
        continue;
      }
      const expression = JSON.stringify(effect.requires_expression);
      const casterOnly = expression === onCaster;
      const others = expression === onOthers;
      const unconditional = { ...effect, requires_expression: [], requires_default: "SATISFIED" };
      if (alwaysInPvE(casterOnly || others ? unconditional : effect)) {
        effects.push({ effect, perFoe: perFoe || others });
        collect(effect.child_effects, perFoe || others);
      }
    }
  };
  collect(data.effects, false);
  const cap = targetCap(data);
  for (const { effect, perFoe } of effects) {
    for (const t of effect.templates || []) {
      // In an effect on everyone but the caster, only what targets the caster is the caster's
      // (Hybrid Melee's per-foe resistance); the rest is for the others (Grant Cover's defense
      // for teammates).
      const self =
        t.target === "Self" || (!perFoe && selfAffected && (t.target === "AnyAffected" || t.target === "SelfAndPets"));
      // Incarnate powers work through hidden powers they grant while they run (Hybrid's
      // extra regeneration): count what those do too.
      if (self && data.full_name.startsWith("Incarnate.") && t.attribs.includes("Grant_Power")) {
        for (const name of t.params?.power_names ?? []) {
          const granted = powerFiles.get(name);
          if (granted && granted.type === "Auto") {
            result.push(...selfEffects({ ...granted, type: data.type }));
          }
        }
        continue;
      }
      const factor = t.type === "Magnitude" && !t.magnitude_expression?.length ? 1 : expressionFactor(t, null);
      if (!self || !factor) {
        continue;
      }
      // A penalty that waits for the buff to end is a crash too, even untagged (Elude's
      // -Recovery comes 180 seconds in, when its defense ends).
      if (t.delay >= 10 && t.scale < 0) {
        continue;
      }
      const enhanceable = !(t.flags || []).includes("IgnoreStrength");
      const seen = new Set<string>();
      for (const attrib of t.attribs) {
        const stat = bonusStat(attrib, t.aspect);
        if (!stat || seen.has(stat)) {
          continue;
        }
        seen.add(stat);
        // Resistance to mez (unlike damage resistance) isn't enhanced.
        const resists = t.aspect === "Resistance" && !attrib.endsWith("_Dmg");
        const type = (enhanceable && !resists && boostType(attrib, t.table, allowed)) || "";
        const duration = lasting ? seconds(t.duration) : 0;
        // The most foes it counts for: 0 when it comes once whatever the foes.
        const stacks = hitsFoes && t.target === "Self" && perHitStacking.has(t.stack);
        const foes = perFoe || stacks ? Math.min(cap, t.stack === "RefreshToCount" ? t.stack_limit || cap : cap) : 0;
        result.push(
          `[${quote(stat)}, "${tableName(t.table)}", ${+(t.scale * (t.magnitude ?? 1) * factor).toFixed(5)}, "${type}", ${duration}, ${foes}]`,
        );
      }
    }
  }
  return result;
}

// A toggle that's off by default: one that only moves the character (Sprint, Fly, Super
// Speed), since it's not run in a fight, or that changes what the character is (Hibernate,
// Kheldian forms, Walk).
const movementAttribs =
  /Speed$|^Jump|^Fly$|^Movement|^Stealth|^Translucency|^Immobilized$|^Set_Mode$|^Global_Chance_Mod$|^Grant_Power$|^Ninja_Run$|^ThreatLevel$|^Null$|^PerceptionRadius$|^Knock|^Repel$/;
function isOffByDefault(data: Json): boolean {
  if (data.type !== "Toggle") {
    return false;
  }
  const attribs = (data.effects || []).flatMap((effect: Json) =>
    (effect.templates || []).filter((t: Json) => t.target === "Self").flatMap((t: Json) => t.attribs),
  );
  if (attribs.some((a: string) => /^(Untouchable|Intangible|Set_Costume|OnlyAffectsSelf)$/.test(a))) {
    return true;
  }
  return attribs.some((a: string) => /Speed$|^Fly$/.test(a)) && attribs.every((a: string) => movementAttribs.test(a));
}

// Some powers have no effects of their own and redirect to another power, picked by game
// state (Consume Psyche always; snipes by whether the character is in combat). Follow the
// usual case: the unconditional fallback, or the branch for a caster or target that's
// still standing, over a defeated one. Without either, the first.
const aliveTest = /HitPoints%? (source|target)> 0 >$/;
function redirected(data: Json, depth = 0): Json {
  const redirects: Json[] = data.redirect || [];
  if ((data.effects || []).length > 0 || redirects.length === 0 || depth > 4) {
    return data;
  }
  const usual =
    redirects.find((r) => aliveTest.test((r.condition_expression || []).join(" "))) ??
    redirects.find((r) => (r.condition_expression || []).join(" ") === "1") ??
    redirects[0];
  const target = powerFiles.get(usual.name);
  return target ? redirected(target, depth + 1) : data;
}

// Whether a power rolls to hit: it affects foes, and isn't autohit against them.
function needsHitCheck(data: Json): boolean {
  const foes = (list: string[] | null) => (list || []).some((t) => t === "Foe" || t === "Any");
  return foes(data.targets_affected) && !foes(data.targets_autohit);
}

// Summoned entities (game_data/entities), by name, lowercased: their AI and powers.
const entities = new Map<string, Json>();
if (fs.existsSync(`${root}/entities`)) {
  for (const file of fs.readdirSync(`${root}/entities`)) {
    const entity = file.endsWith(".json") ? readJson(`${root}/entities/${file}`) : null;
    if (entity?.name) {
      entities.set(entity.name.toLowerCase(), entity);
    }
  }
}

// AI that just stands there firing its powers: a pseudopet's (Rain of Fire's), not a pet's.
const pseudopetAI = new Set(["Pets_Ignore", "Default_Stationary_Untargetable", "Pets_Stationary"]);
// Longer lived summons fight on their own like pets (Voltaic Sentinel), which atlas doesn't rate.
const PSEUDOPET_LIFE = 120;

// The damage types a -Resistance effect covers, named as damage is ("Negative Energy").
const damageKinds = (attribs: string[]) =>
  attribs.filter((a) => a.endsWith("_Dmg") && a !== "Heal_Dmg").map((a) => a.replace(/_Dmg$/, "").replace(/_/g, " "));

// What a template does to foes' damage resistance, if anything: [kinds, table, scale (the
// size of the debuff, positive), seconds].
function resistanceDebuff(t: Json): [string[], string, number, number] | null {
  const kinds = damageKinds(t.attribs || []);
  if (t.aspect !== "Resistance" || !kinds.length || t.scale >= 0 || t.target === "Self" || t.target === "Caster") {
    return null;
  }
  if (t.type !== "Magnitude" || t.magnitude_expression?.length) {
    return null;
  }
  return [kinds, tableName(t.table), +(-t.scale * (t.magnitude || 1)).toFixed(4), seconds(t.duration)];
}

// Foes' damage resistance a power lowers when it hits (Disruption Aura, Shriek):
// [kinds, table, scale, seconds, chance]. Effects with a chance count it.
function foeDebuffs(effects: Json[], depth = 0): string[] {
  const result: string[] = [];
  for (const effect of effects || []) {
    if (depth > 3 || (effect.tags || []).includes("Crash") || effect.ppm > 0) {
      continue;
    }
    if (!alwaysInPvE({ ...effect, chance: 1 })) {
      continue;
    }
    for (const t of effect.templates || []) {
      const debuff = resistanceDebuff(t);
      if (debuff) {
        const [kinds, table, scale, duration] = debuff;
        result.push(`[${JSON.stringify(kinds)}, "${table}", ${scale}, ${duration}, ${effect.chance ?? 1}]`);
      }
    }
    result.push(...foeDebuffs(effect.child_effects, depth + 1));
  }
  return result;
}

// For a power that does its damage through a pseudopet: [radius of the pseudopet's power,
// the pseudopet's life in seconds], else null. Procs slotted in it go off from the
// pseudopet, by its area, a chance each 10 seconds it lives.
// The third number is 1 when the pseudopet's attacks roll to hit.
function pseudopetInfo(effects: Json[], depth = 0): [number, number, number] | null {
  for (const effect of effects || []) {
    const unconditional =
      JSON.stringify(effect.requires_expression) === onCaster ? { ...effect, requires_expression: [] } : effect;
    if (!alwaysInPvE(unconditional) || depth > 3) {
      continue;
    }
    for (const t of effect.templates || []) {
      if (!t.attribs.includes("Create_Entity") || !pseudopetDamage([unconditional]).length) {
        continue;
      }
      const params = t.params || {};
      const entity = params.entity_def ? entities.get(params.entity_def.toLowerCase()) : null;
      const powers: string[] = entity ? entity.defaults.power_full_names || [] : params.redirects || [];
      const pets = powers.map((name) => redirected(powerFiles.get(name) ?? {}));
      const radius = Math.max(0, ...pets.map((pet) => pet.radius || 0));
      return [radius, seconds(t.duration), pets.some(needsHitCheck) ? 1 : 0];
    }
    const child = pseudopetInfo(effect.child_effects, depth + 1);
    if (child) {
      return child;
    }
  }
  return null;
}

// Damage a power does through pseudopets: summoned things that can't be commanded and just
// fire their powers until they vanish (Rain of Fire, Meteor, Category Five). Each of their
// powers counts once, or once per pulse over the summon's life. Their powers take the
// caster's enhancements. Pets proper (henchmen, Phantasm, Gun Drone) are left out.
function pseudopetDamage(effects: Json[], depth = 0): string[] {
  const damage: string[] = [];
  for (const effect of effects || []) {
    // A summon cast on the caster's own spot (Sonic Boom's) only needs the target to be the
    // caster, which it always is.
    const unconditional =
      JSON.stringify(effect.requires_expression) === onCaster ? { ...effect, requires_expression: [] } : effect;
    if (!alwaysInPvE(unconditional) || (effect.tags || []).includes("Crash") || depth > 3) {
      continue;
    }
    damage.push(...pseudopetDamage(effect.child_effects, depth + 1));
    for (const t of effect.templates || []) {
      if (!t.attribs.includes("Create_Entity")) {
        continue;
      }
      const life = seconds(t.duration);
      const params = t.params || {};
      const entity = params.entity_def ? entities.get(params.entity_def.toLowerCase()) : null;
      const pseudopet = entity
        ? !entity.commandable_pet && pseudopetAI.has(entity.defaults?.ai_config)
        : !params.entity_def && (params.redirects || []).length > 0;
      // Chain jumps (Ion Judgement's) carry the chain on to other foes, not the one hit.
      const jump = /_Jump\d*$/i.test(params.entity_def || "");
      if (!pseudopet || jump || !(life > 0) || life > PSEUDOPET_LIFE) {
        continue;
      }
      const powers: string[] = entity ? entity.defaults.power_full_names || [] : params.redirects;
      for (const name of powers) {
        const original = powerFiles.get(name);
        if (!original) {
          continue;
        }
        const pet = redirected(original);
        const period = pet.activate_period ?? 0;
        // An auto or toggle power pulses each period while the summon lasts; anything else,
        // or one with a period past the summon's life, goes off once.
        const pulses = pet.type !== "Click" && period > 0 && period < life ? Math.floor(life / period) : 1;
        const petEffects = [...(pet.effects || []), ...executedEffects(pet.effects)];
        for (const each of powerDamage(petEffects)) {
          // [type, table, scale, enhanceable]: scale times the pulses.
          damage.push(
            each.replace(
              /, (-?[\d.e-]+), (true|false)\]$/,
              (_, scale) => `, ${+(parseFloat(scale) * pulses).toFixed(4)}, true]`,
            ),
          );
        }
      }
    }
  }
  return damage;
}

// Some powers do their work by running another power on what they hit (Head Splitter runs
// Redirects.Broad_Sword.Head_Splitter, or its glancing version on a near miss): their
// effects, followed through redirects, count as the power's own. Of several, the first.
function executedEffects(effects: Json[], depth = 0): Json[] {
  const result: Json[] = [];
  for (const effect of effects || []) {
    // Crashes run their penalty as a power too (Power Surge's): not part of the power.
    if (!alwaysInPvE(effect) || (effect.tags || []).includes("Crash") || depth > 3) {
      continue;
    }
    for (const t of effect.templates || []) {
      const name = t.attribs.includes("Execute_Power") ? t.params?.power_names?.[0] : undefined;
      const executed = name && powerFiles.get(name);
      if (executed) {
        const target = redirected(executed);
        result.push(...(target.effects || []), ...executedEffects(target.effects, depth + 1));
      }
    }
    result.push(...executedEffects(effect.child_effects, depth + 1));
  }
  return result;
}

function load_power(power_name: string): string {
  const original = powerFiles.get(power_name);
  if (!original) {
    throw new Error(`No exported power ${power_name}`);
  }
  // What the power does comes from where it redirects; what it costs and takes, from itself.
  const target = redirected(original);
  const data = {
    ...original,
    effects: [...(target.effects || []), ...executedEffects(target.effects)],
    targets_affected: target.targets_affected,
    targets_autohit: target.targets_autohit,
  };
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

  const pseudopet = pseudopetInfo(data.effects);
  const basePowerArgs = `${power_type}, "${full_name}", ${quote(data.display_name)}, "${powerIcon(data.icon)}", ${quote(requires)}, ${data.auto_issue}, ${data.available_level}, ${data.accuracy}, ${data.range}, ${data.activation_time}, ${data.recharge_time}, ${data.endurance_cost}, ${boosts_allowed}, ${allowed_boostset_cats}, ${ignore_strength}, ${strengths_disallowed}, ${quote(data.display_short_help)}, [${[...powerDamage(data.effects), ...pseudopetDamage(data.effects)].join(", ")}], [${selfEffects(data).join(", ")}], ${data.activate_period ?? 0}, ${isOffByDefault(data)}, ${needsHitCheck(data) || !!pseudopet?.[2]}, ${targetCap(data)}, [${foeDebuffs(data.effects).join(", ")}], ${JSON.stringify(pseudopet?.slice(0, 2) ?? null)}`;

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

// Brutes' Fury: the damage buff per point of Fury, from the inherent's expression
// [kRage, source>, .02, *] (Fury times 0.02).
function furyDamage(): number {
  const data = readJson(`${powersDir}/inherent/inherent/rage_buff.json`);
  for (const effect of data.effects) {
    for (const t of effect.templates) {
      const expression: string[] = t.magnitude_expression || [];
      if (t.attribs.some((a: string) => a.endsWith("_Dmg")) && expression[0] === "kRage") {
        return parseFloat(expression[2]);
      }
    }
  }
  throw new Error("No Fury damage in Rage_Buff");
}

function archetype(file: string): string {
  const { name, display_name, icon, primary_category, secondary_category } = readJson(`${root}/tables/${file}`);
  const primary = load_category(primary_category, "PrimaryPowerSet");
  const secondary = load_category(secondary_category, "SecondaryPowerSet");
  const at = name.replace(/^Class_/, "").toLowerCase();
  const { named_tables, attribs } = readJson(`${root}/tables/${file}`);
  // Level 50 values of the tables powers refer to (damage, buffs, ...).
  const tables = Object.keys(named_tables)
    .filter((table) => named_tables[table][49])
    .map((table) => `${table}: ${+named_tables[table][49].toFixed(4)}`);
  // Level 50 bases and caps.
  const at50 = (value: number | number[]) => +(Array.isArray(value) ? value[49] : value).toFixed(4);
  const limits = {
    hit_points: at50(attribs.hit_points),
    hp_cap: at50(attribs.hp_cap),
    absorb_cap: at50(attribs.absorb_cap),
    resistance_cap: at50(attribs.resistance_cap),
    damage_cap: at50(attribs.damage_cap),
    recharge_cap: at50(attribs.recharge_cap),
    to_hit_base: at50(attribs.to_hit_base),
    regeneration_base: at50(attribs.regeneration_base),
    regeneration_cap: at50(attribs.regeneration_cap),
    recovery_base: at50(attribs.recovery_base),
    recovery_cap: at50(attribs.recovery_cap),
    max_endurance: at50(attribs.max_endurance),
    max_endurance_cap: at50(attribs.max_endurance_cap),
    fury_damage: name === "Class_Brute" ? furyDamage() : 0,
  };
  const list = `[\n    ${[...primary, ...secondary].join(",\n    ")},\n    ...applicable(epics, "${at}"),\n    ...pools\n  ]`;
  return `new Archetype("${at}", ${quote(display_name)}, "${archetypeIcon(icon)}", { ${tables.join(", ")} }, ${list}, ${JSON.stringify(limits)})`;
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

// Inherent powers every character has from creation that can be slotted, outside the power
// picks. In the order a build stores them: the ones people slot most first.
const inherentPowers = [
  "Inherent.Fitness.Stamina",
  "Inherent.Fitness.Health",
  "Inherent.Fitness.Hurdle",
  "Inherent.Fitness.Swift",
  "Inherent.Inherent.Sprint",
  "Inherent.Inherent.Brawl",
];

function inherents(): string {
  return `const inherents = new InherentPowerSet("inherent", "Inherent.Inherent", "Inherent", [\n  ${inherentPowers.map(load_power).join(",\n  ")},\n]);`;
}

// Incarnate slots Homecoming has opened, in the order the game lists them. Genesis and the
// rest exist in the files but aren't live.
const incarnateSlots = ["alpha", "judgement", "interface", "lore", "destiny", "hybrid"];

// Only the tier 4 (very rare) powers of each slot: on Homecoming everyone gets there, so
// the path up to it isn't worth planning. They're the ones with very rare icons.
function incarnates(): string {
  const sets = incarnateSlots.map((slot) => {
    const index = powersetIndex("incarnate", slot);
    const names = index.powers.filter((name: string) => iconStem(powerFiles.get(name)?.icon).endsWith("_veryrare"));
    if (slot === "alpha") {
      incarnateBoostPowers.push(...names);
    }
    incarnateShiftPowers.push(...names);
    const powers = names.map(load_power);
    if (powers.length === 0) {
      throw new Error(`No tier 4 powers in Incarnate.${index.display_name}`);
    }
    return `new IncarnatePowerSet("${slot}", "${index.key}", ${quote(index.display_name)}, [\n    ${powers.join(",\n    ")},\n  ])`;
  });
  return `const incarnates = [\n  ${sets.join(",\n  ")},\n];`;
}

// Alpha powers work by granting hidden GlobalBoost powers, one per enhancement type, named
// for it ("Damage_Plus_Very_Rare", "Defense_Debuff_Very_Rare").
const alphaTypes: Record<string, string> = {
  accuracy: "Accuracy",
  confuse: "Confuse",
  damage: "Damage",
  defense_buff: "Buff_Defense",
  defense_debuff: "Debuff_Defense",
  endurance_reduction: "EnduranceDiscount",
  fear: "Fear",
  fly: "SpeedFlying",
  heal: "Heal",
  hold: "Hold",
  immobilize: "Immobilize",
  intangible: "Heal",
  interrupt: "Interrupt",
  jump: "Jump",
  knockback: "Knockback",
  range: "Range",
  recharge: "Recharge",
  recovery: "Recovery",
  res_damage: "Res_Damage",
  run: "SpeedRunning",
  sleep: "Sleep",
  snare: "Slow",
  stun: "Stun",
  taunt: "Taunt",
  tohit_buff: "Buff_ToHit",
  tohit_debuff: "Debuff_ToHit",
};

// What each Alpha power adds to the enhancement of every power that takes the type:
// [type, the part enhancement diversification applies to, the part it doesn't].
function alphaBoosts(): string {
  const rows = incarnateBoostPowers.map((full_name) => {
    const boosts: string[] = [];
    for (const effect of powerFiles.get(full_name).effects) {
      for (const t of effect.templates) {
        if (!t.attribs.includes("Grant_Power")) {
          continue;
        }
        for (const name of t.params?.power_names ?? []) {
          const granted = powerFiles.get(name);
          const key = name
            .split(".")
            .at(-1)
            .toLowerCase()
            .replace(/(_plus)?_very_rare$/, "");
          const type = alphaTypes[key];
          if (!granted || granted.type !== "GlobalBoost" || !type) {
            throw new Error(`Don't know what ${name} (from ${full_name}) boosts`);
          }
          // The first effect is the boost; some have a second for related attributes.
          const parts = granted.effects[0].templates.filter((each: Json) => each.aspect === "Strength");
          const amount = (free: boolean) =>
            +parts
              .filter((each: Json) => (each.flags || []).includes("BoostIgnoreDiminishing") === free)
              .reduce((sum: number, each: Json) => sum + each.scale * (each.magnitude ?? 1), 0)
              .toFixed(4);
          boosts.push(`["${type}", ${amount(false)}, ${amount(true)}]`);
        }
      }
    }
    return `  ${JSON.stringify(full_name)}: [${boosts.join(", ")}],`;
  });
  return `const incarnateBoosts: Record<string, Array<[string, number, number]>> = {\n${rows.join("\n")}\n};`;
}
const incarnateBoostPowers: string[] = [];

// The level shift each incarnate power gives: [everywhere, only in incarnate content]. Alpha's
// is its own Combat_Mod_Shift; Destiny's and Lore's come from a granted Level_Shift power
// whose shift needs an incarnate zone or trial.
function incarnateShifts(): string {
  const shiftOf = (data: Json): [number, number] => {
    const shift: [number, number] = [0, 0];
    const walk = (effects: Json[]) => {
      for (const effect of effects || []) {
        for (const t of effect.templates || []) {
          if (t.attribs.includes("Combat_Mod_Shift")) {
            shift[(effect.requires_expression || []).length ? 1 : 0] += t.scale * (t.magnitude ?? 1);
          }
          if (t.attribs.includes("Grant_Power")) {
            for (const name of t.params?.power_names ?? []) {
              const granted = powerFiles.get(name);
              if (granted && /Level_Shift$/.test(name)) {
                const [always, incarnate] = shiftOf(granted);
                shift[0] += always;
                shift[1] += incarnate;
              }
            }
          }
        }
        walk(effect.child_effects);
      }
    };
    walk(data.effects);
    return shift;
  };
  const rows = incarnateShiftPowers.flatMap((full_name) => {
    const shift = shiftOf(powerFiles.get(full_name));
    return shift[0] || shift[1] ? [`  ${JSON.stringify(full_name)}: [${shift.join(", ")}],`] : [];
  });
  return `const incarnateShifts: Record<string, [number, number]> = {\n${rows.join("\n")}\n};`;
}
const incarnateShiftPowers: string[] = [];

// Builds store an incarnate power as its index in this list: append only, like enhancements.
function incarnateSymbols(code: string): void {
  const path = "src/avro/incarnate.ts";
  const existing: string[] = fs.existsSync(path)
    ? [...fs.readFileSync(path, "utf8").matchAll(/^\s*"([^"]*)",?$/gm)].map((m) => m[1])
    : [""];
  const names = [...code.matchAll(/"(Incarnate\.[A-Za-z_]+\.[A-Za-z0-9_]+)"/g)].map((m) => m[1]);
  const symbols = [...existing, ...names.filter((name) => !existing.includes(name))];
  fs.writeFileSync(
    path,
    `\
// Generated by src/rules/data.ts. A build stores each incarnate power as its index here.
// Append only: reordering or removing names corrupts existing builds. Index 0 is empty.
export const incarnateSymbols: Array<string> = [
${symbols.map((name) => `  ${JSON.stringify(name)},`).join("\n")}
];
`,
  );
}

function archetypes(): string {
  return `const archetypes = [\n  ${playerArchetypes().map(archetype).join(",\n  ")}\n];`;
}

// The level of each power pick: 1, 1, 2, 4, ... 49 (the schedule is 0-based).
function powerLevels(): string {
  const { schedule } = readJson(`${powersDir}/leveling_schedule.json`);
  const levels = (list: number[]) => `[${list.map((level: number) => level + 1).join(", ")}]`;
  return [
    `const powerLevels = ${levels(schedule.power)};`,
    // The level each added enhancement slot is granted at (67 of them, 3, 3, 5, ... 50, 50, 50).
    `const slotLevels = ${levels(schedule.assignable_boost)};`,
    // The level each pool powerset (first, second, ...) and the epic powerset open up at.
    `const poolLevels = ${levels(schedule.pool_power_set)};`,
    `const epicLevel = ${schedule.epic_power_set[0] + 1};`,
  ].join("\n");
}

function ruleset(): string {
  const { revision } = readJson(`${root}/source.json`);
  return `export const ruleset = new Ruleset("${revision}", archetypes, enhancements, boostSets, strengthTables, diversification, powerLevels, inherents, slotLevels, poolLevels, epicLevel, incarnates, incarnateBoosts, incarnateShifts);`;
}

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

// boost directory name -> set rarity, and -> set category ("Ranged AoE Damage")
const setRarity = new Map<string, string>();
const setGroup = new Map<string, string>();
for (const set of readJson(`${powersDir}/boostsets.json`)) {
  for (const list of set.boostlists || []) {
    for (const boost of list.boosts) {
      setRarity.set(boost.split(".")[1].toLowerCase(), set.rarity);
      // Archetype sets are colored per set, so they're looked up by set name.
      setGroup.set(
        boost.split(".")[1].toLowerCase(),
        set.group_name.endsWith("Archetype Sets") ? set.display_name.replace(/^Superior /, "") : set.group_name,
      );
    }
  }
}

// Set art is drawn on a transparent background: the game puts it over a disc colored by
// the set's category, the same discs basic enhancements use (damage sets red, slows dark
// teal). The game data doesn't say which, so this is matched by hand, checked against the
// Homecoming wiki's icons. Archetype sets go by set (Superior versions share their base
// set's disc): the control ones hold orange, the rest damage red.
const setPogs: Record<string, string> = {
  "Melee Damage": "e_pog_damage",
  "Melee AoE Damage": "e_pog_damage",
  "Ranged Damage": "e_pog_damage",
  "Ranged AoE Damage": "e_pog_damage",
  "Sniper Attacks": "e_pog_damage",
  "Pet Damage": "e_pog_damage",
  "Recharge Intensive Pets": "e_pog_damage",
  "Universal Damage Sets": "e_pog_damage",
  "Defense Sets": "e_pog_buff_defense",
  "Defense Debuff": "e_pog_debuff_defense",
  "Accurate Defense Debuff": "e_pog_debuff_defense",
  "Resist Damage": "e_pog_buff_damage_resist",
  Healing: "e_pog_heal",
  "Accurate Healing": "e_pog_heal",
  "To Hit Buff": "e_pog_buff_to_hit",
  "To Hit Debuff": "e_pog_debuff_to_hit",
  "Accurate To-Hit Debuff": "e_pog_debuff_to_hit",
  "Endurance Modification": "e_pog_recovery",
  Confuse: "e_pog_confusion_duration",
  Fear: "e_pog_fear_duration",
  Holds: "e_pog_hold_duration",
  Immobilize: "e_pog_immobilization_duration",
  Sleep: "e_pog_sleep_duration",
  Stuns: "e_pog_stun_duration",
  "Slow Movement": "e_pog_slow_movement",
  Knockback: "e_pog_knockback_distance",
  "Threat Duration": "e_pog_taunt_duration",
  Flight: "e_pog_fly_speed",
  Leaping: "e_pog_jump_distance",
  "Leaping & Sprints": "e_pog_jump_distance",
  Running: "e_pog_run_speed",
  "Running & Sprints": "e_pog_run_speed",
  Teleport: "e_pog_range_increase",
  "Universal Travel": "e_pog_range_increase",
  "Will of the Controller": "e_pog_hold_duration",
  "Overpowering Presence": "e_pog_hold_duration",
  "Ascendancy of the Dominator": "e_pog_hold_duration",
  "Dominating Grasp": "e_pog_hold_duration",
  "Blaster's Wrath": "e_pog_damage",
  "Defiant Barrage": "e_pog_damage",
  "Brute's Fury": "e_pog_damage",
  "Unrelenting Fury": "e_pog_damage",
  "Malice of the Corruptor": "e_pog_damage",
  "Scourging Blast": "e_pog_damage",
  "Defender's Bastion": "e_pog_damage",
  "Vigilant Assault": "e_pog_damage",
  "Kheldian's Grace": "e_pog_damage",
  "Essence Transfer": "e_pog_damage",
  "Command of the Mastermind": "e_pog_damage",
  "Mark of Supremacy": "e_pog_damage",
  "Scrapper's Strike": "e_pog_damage",
  "Critical Strikes": "e_pog_damage",
  "Sentinel's Ward": "e_pog_damage",
  "Opportunity Strikes": "e_pog_damage",
  "Dominion of Arachnos": "e_pog_damage",
  "Spider's Bite": "e_pog_damage",
  "Stalker's Guile": "e_pog_damage",
  "Assassin's Mark": "e_pog_damage",
  "Might of the Tanker": "e_pog_damage",
  "Gauntleted Fist": "e_pog_damage",
};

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
  const pog = pogs[stem.replace(/^gen_|_01$/g, "")] ?? setPogs[setGroup.get(name) ?? ""];
  const previous = icons.enhancements.get(file);
  if (previous && previous.pog !== pog) {
    throw new Error(`${file} is drawn on both ${previous.pog} and ${pog}`);
  }
  icons.enhancements.set(file, pog ? { icon: iconStem(icon), frame, pog } : { icon: iconStem(icon), frame });
  return file;
}

// Basic enhancement art is grey: the game draws it over a disc colored by type
// (yellow accuracy, red damage, ...). Icon stem (e_icon_gen_<stem>_01) -> disc texture.
const pogs: Record<string, string> = {
  accuracy: "e_pog_accuracy",
  confuse: "e_pog_confusion_duration",
  damage: "e_pog_damage",
  defense_buff: "e_pog_buff_defense",
  defense_debuff: "e_pog_debuff_defense",
  drain_end: "e_pog_end_drain",
  endurance_disc: "e_pog_end_discount",
  fear: "e_pog_fear_duration",
  fly: "e_pog_fly_speed",
  heal: "e_pog_heal",
  hold: "e_pog_hold_duration",
  immobilize: "e_pog_immobilization_duration",
  intangible: "e_pog_intagibility_duration",
  interupt: "e_pog_interrupt_times",
  jump_distance: "e_pog_jump_distance",
  jump_height: "e_pog_leap_height",
  knockback: "e_pog_knockback_distance",
  range: "e_pog_range_increase",
  recharge: "e_pog_recharge_time",
  recovery: "e_pog_recovery",
  resist_damage: "e_pog_buff_damage_resist",
  run: "e_pog_run_speed",
  sleep: "e_pog_sleep_duration",
  snare: "e_pog_slow_movement",
  stun: "e_pog_stun_duration",
  taunt: "e_pog_taunt_duration",
  to_hit_buff: "e_pog_buff_to_hit",
  to_hit_debuff: "e_pog_debuff_to_hit",
};

// Which enhancement type an effect of a piece improves, from the attribute it boosts.
// Defense and ToHit pieces can be buffs or debuffs; the piece's own types decide.
const defenseAttribs = new Set([
  "Base_Defense",
  "Toxic",
  "Melee",
  "Ranged",
  "Area",
  "Smashing",
  "Lethal",
  "Fire",
  "Cold",
  "Energy",
  "Negative_Energy",
  "Psionic",
]);
const attribTypes: Record<string, string> = {
  Accuracy: "Accuracy",
  EnduranceDiscount: "EnduranceDiscount",
  RechargeTime: "Recharge",
  Range: "Range",
  Heal_Dmg: "Heal",
  HitPoints: "Heal",
  Absorb: "Heal",
  Confused: "Confuse",
  Held: "Hold",
  Sleep: "Sleep",
  Immobilized: "Immobilize",
  Stunned: "Stun",
  Taunt: "Taunt",
  Untouchable: "Taunt",
  Terrorized: "Fear",
  Afraid: "Fear",
  Knockup: "Knockback",
  Knockback: "Knockback",
  Endurance: "Recovery",
  Recovery: "Recovery",
  Regeneration: "Heal",
  RunningSpeed: "SpeedRunning",
  FlyingSpeed: "SpeedFlying",
  JumpingSpeed: "Jump",
  JumpHeight: "Jump",
  InterruptTime: "Interrupt",
  SpeedRunning: "SpeedRunning",
};

function boostType(attrib: string, table: string, allowed: string[]): string | undefined {
  if (/Speed$/.test(attrib) && allowed.includes("Slow")) {
    return "Slow";
  }
  if (attrib === "ToHit") {
    return allowed.includes("Debuff_ToHit") ? "Debuff_ToHit" : "Buff_ToHit";
  }
  if (defenseAttribs.has(attrib)) {
    return allowed.includes("Debuff_Defense") ? "Debuff_Defense" : "Buff_Defense";
  }
  if (attrib.endsWith("_Dmg") && attrib !== "Heal_Dmg") {
    // Resistance pieces boost the same attributes as damage. The piece's own types say
    // which; failing that, resistance uses the schedule B table.
    if (allowed.includes("Res_Damage") !== allowed.includes("Damage")) {
      return allowed.includes("Res_Damage") ? "Res_Damage" : "Damage";
    }
    return table.endsWith("Boosts_20") ? "Res_Damage" : "Damage";
  }
  return attribTypes[attrib];
}

// Enhancement strength tables (Melee_Boosts_33, ...) are the same for every archetype.
const boostTables = new Set<string>();

// [type, table, scale] for each enhancement type a piece improves.
function pieceBoosts(data: Json): string[] {
  const allowed: string[] = data.boosts_allowed || [];
  const seen = new Set<string>();
  const boosts: string[] = [];
  for (const effect of data.effects || []) {
    if (effect.is_pvp === "PVP_ONLY" || effect.requires_pv === "PVP_ONLY") {
      continue;
    }
    // One effect can boost several types: a mez HO boosts hold, stun, sleep, ...
    for (const t of (effect.templates || []).filter((t: Json) => (t.flags || []).includes("Boost"))) {
      for (const attrib of t.attribs) {
        const type = boostType(attrib, t.table, allowed);
        if (!type || seen.has(type)) {
          continue;
        }
        seen.add(type);
        boostTables.add(t.table);
        boosts.push(`[${quote(type)}, "${t.table}", ${t.scale}]`);
      }
    }
  }
  return boosts;
}

// What a piece does for the character just by being slotted (Numina's +Regeneration,
// Miracle's +Recovery): [stat, value] for its always-on effects on the character that
// aren't enhancement.
function pieceGlobals(data: Json): string[] {
  const result: string[] = [];
  for (const effect of data.effects || []) {
    if (!alwaysInPvE(effect)) {
      continue;
    }
    for (const t of effect.templates || []) {
      if ((t.flags || []).includes("Boost") || t.target !== "Self" || t.type !== "Magnitude") {
        continue;
      }
      if (t.table !== "Melee_Ones" || t.magnitude_expression?.length) {
        continue;
      }
      for (const stat of new Set(t.attribs.map((a: string) => bonusStat(a, t.aspect)))) {
        if (stat) {
          result.push(`[${quote(stat as string)}, ${+t.scale.toFixed(5)}]`);
        }
      }
    }
  }
  return result;
}

// Damage the piece has a chance to do to foes in PvE (Mako's Bite's chance for lethal):
// [type, table, scale, ppm, chance]. Damage enhancement and buffs don't change it
// (IgnoreStrength), so it's left as is.
function pieceProcs(data: Json): string[] {
  const result: string[] = [];
  const walk = (effects: Json[]) => {
    for (const effect of effects || []) {
      if (
        effect.requires_pv === "PVP_ONLY" ||
        effect.is_pvp === "PVP_ONLY" ||
        effect.requires_default === "UNSATISFIED"
      ) {
        continue;
      }
      if (effect.ppm > 0 || effect.chance < 1) {
        for (const t of effect.templates || []) {
          const table = tableName(t.table);
          if (
            (t.flags || []).includes("Boost") ||
            t.target === "Self" ||
            t.type !== "Magnitude" ||
            !/_ProcDamage$/.test(table)
          ) {
            continue;
          }
          for (const attrib of t.attribs) {
            if (attrib.endsWith("_Dmg") && attrib !== "Heal_Dmg") {
              const type = attrib.replace(/_Dmg$/, "").replace(/_/g, " ");
              const scale = +(t.scale * t.magnitude * expectedTicks(t)).toFixed(4);
              result.push(
                `[${quote(type)}, "${table}", ${scale}, ${effect.ppm ?? 0}, ${effect.ppm > 0 ? 1 : effect.chance}]`,
              );
            }
          }
        }
      }
      walk(effect.child_effects);
    }
  };
  walk(data.effects);
  return result;
}

// Foes' damage resistance a piece has a chance to lower (Achilles' Heel):
// [kinds, table, scale, seconds, ppm].
function pieceDebuffs(data: Json): string[] {
  const result: string[] = [];
  for (const effect of data.effects || []) {
    if (
      effect.requires_pv === "PVP_ONLY" ||
      effect.is_pvp === "PVP_ONLY" ||
      effect.requires_default === "UNSATISFIED"
    ) {
      continue;
    }
    if (!(effect.ppm > 0)) {
      continue;
    }
    for (const t of effect.templates || []) {
      const debuff = resistanceDebuff(t);
      if (debuff) {
        const [kinds, table, scale, duration] = debuff;
        result.push(`[${JSON.stringify(kinds)}, "${table}", ${scale}, ${duration}, ${effect.ppm}]`);
      }
    }
  }
  return result;
}

// What a piece has a chance to give the character for a while (Force Feedback's +100%
// recharge for 5 seconds): [stat, value, seconds, ppm], stats named as set bonuses' are.
function pieceBuffs(data: Json): string[] {
  const result: string[] = [];
  for (const effect of data.effects || []) {
    if (effect.requires_pv === "PVP_ONLY" || effect.is_pvp === "PVP_ONLY" || !(effect.ppm > 0)) {
      continue;
    }
    for (const t of effect.templates || []) {
      if (t.target !== "Self" || !t.attribs.includes("Grant_Power")) {
        continue;
      }
      const duration = seconds(t.duration);
      for (const name of t.params?.power_names ?? []) {
        const granted = bonusPowers.get(name);
        for (const each of granted?.effects ?? []) {
          for (const g of each.templates || []) {
            if (g.target !== "Self" || g.table !== "Melee_Ones" || g.type !== "Magnitude") {
              continue;
            }
            for (const stat of new Set(g.attribs.map((a: string) => bonusStat(a, g.aspect)))) {
              if (stat) {
                result.push(
                  `[${quote(stat as string)}, ${+(g.scale * (g.magnitude ?? 1)).toFixed(4)}, ${seconds(g.duration) || duration}, ${effect.ppm}]`,
                );
              }
            }
          }
        }
      }
    }
  }
  return result;
}

const origins = new Set(["Magic", "Mutation", "Natural", "Science", "Technology"]);
// Families atlas offers: invention pieces and the special (uber) enhancements.
// Origin enhancements (TO/DO/SO) and the per-level copies of basic IOs are left out.
const families = /^(crafted|attuned|superior|hamidon|synthetic|titan|hydra|dsync|yins)_/;

function enhancement(dir: string): string {
  if (!families.test(dir) || /^crafted_.*_\d+$/.test(dir) || dir === "crafted_decreased_regeneration") {
    return "";
  }
  const data = readJson(`${powersDir}/boosts/${dir}/${dir}.json`);
  if (!data.boosts_allowed?.length) {
    return "";
  }
  // Developer-only items, e.g. "OmniHack" (needs access level 9).
  if ((data.slot_requires || []).some((token: string) => token.includes("accesslevel"))) {
    return "";
  }
  const name = dir;
  const attuned = name.startsWith("attuned_") || name.startsWith("superior_");
  // The export doesn't include whether a piece can be boosted; crafted set pieces mostly can.
  const boostable = name.startsWith("crafted_");
  const icon = enhancementIcon(name, data.icon, attuned);
  const allowed = boostFlag(data.boosts_allowed.filter((type: string) => !origins.has(type)));
  return `new Enhancement("${name}", ${quote(data.display_name)}, "${icon}", ${attuned}, ${boostable}, ${quote(infix(data.slot_requires))}, ${allowed}, [${pieceBoosts(data).join(", ")}], [${pieceGlobals(data).join(", ")}], [${pieceProcs(data).join(", ")}], [${pieceDebuffs(data).join(", ")}], [${pieceBuffs(data).join(", ")}])`;
}

// The set's piece names, one per slot of the set: the crafted piece where there is one,
// else its attuned or superior version.
// Set bonus powers, by full name.
const bonusPowers = new Map<string, Json>();
for (const sub of ["set_bonus", "global_bonus"]) {
  const dir = `${powersDir}/set_bonus/${sub}`;
  for (const file of fs.readdirSync(dir)) {
    if (file.endsWith(".json") && file !== "index.json") {
      const data = readJson(`${dir}/${file}`);
      if (data.full_name) {
        bonusPowers.set(data.full_name, data);
      }
    }
  }
}

const bonusDefense: Record<string, string> = {
  Base_Defense: "All",
  Melee: "Melee",
  Ranged: "Ranged",
  Area: "AoE",
  Smashing: "Smashing",
  Lethal: "Lethal",
  Fire: "Fire",
  Cold: "Cold",
  Energy: "Energy",
  Negative_Energy: "Negative",
  Psionic: "Psionic",
  Toxic: "Toxic",
};
const mezAttribs = new Set([
  "Confused",
  "Terrorized",
  "Held",
  "Immobilized",
  "Stunned",
  "Sleep",
  "Knockup",
  "Knockback",
]);
const mezNames: Record<string, string> = {
  Confused: "Confuse",
  Terrorized: "Fear",
  Held: "Hold",
  Immobilized: "Immobilize",
  Stunned: "Stun",
  Sleep: "Sleep",
};

// The stat a set bonus effect raises, e.g. "Defense (Melee)", "Recharge", or undefined
// for effects atlas doesn't rank (procs, pet auras, PvP-only effects).
function bonusStat(attrib: string, aspect: string): string | undefined {
  if (aspect === "Current" && attrib in bonusDefense) {
    return `Defense (${bonusDefense[attrib]})`;
  }
  if (aspect === "Resistance") {
    if (attrib.endsWith("_Dmg")) {
      return `Resistance (${attrib.replace(/_Dmg$/, "").replace("Negative_Energy", "Negative")})`;
    }
    if (mezAttribs.has(attrib)) {
      return "Mez resistance";
    }
    // Resistance to defense debuffs (Super Reflexes' passives): keeps defense from cascading
    // away when foes debuff it.
    if (attrib in bonusDefense) {
      return "Defense debuff resistance";
    }
    if (/Speed$|^RechargeTime$/.test(attrib)) {
      return "Slow resistance";
    }
    return undefined;
  }
  if (aspect === "Strength") {
    if (attrib === "RechargeTime") return "Recharge";
    if (attrib === "Accuracy") return "Accuracy";
    if (attrib === "Heal_Dmg") return "Healing";
    if (attrib.endsWith("_Dmg")) return "Damage";
    if (attrib === "Range") return "Range";
    if (attrib === "EnduranceDiscount") return "Endurance discount";
    if (attrib in mezNames) return `${mezNames[attrib]} duration`;
    return undefined;
  }
  if (aspect === "Maximum") {
    if (attrib === "HitPoints") return "Max HP";
    if (attrib === "Endurance") return "Max endurance";
    if (attrib === "Absorb") return "Absorb";
  }
  if (aspect === "Current") {
    if (attrib === "Recovery") return "Recovery";
    if (attrib === "Regeneration") return "Regeneration";
    if (attrib === "ToHit") return "To Hit";
    if (/^(Running|Flying|Jumping)Speed$/.test(attrib)) return "Movement speed";
    if (attrib === "Knockup" || attrib === "Knockback") return "Knockback protection";
  }
  return undefined;
}

// [[stat, value], ...] for what a bonus power does to the character in PvE.
function bonusStats(power: Json): Array<[string, number]> {
  const stats = new Map<string, number>();
  for (const effect of [...(power.activation_effects || []), ...(power.effects || [])]) {
    if (effect.is_pvp === "PVP_ONLY" || effect.requires_pv === "PVP_ONLY") {
      continue;
    }
    for (const t of effect.templates || []) {
      // Amounts from a formula (Reactive Defenses scales with missing health) can't be ranked.
      if (t.target !== "Self" || /SetBonusPetShare/.test(t.table) || t.magnitude_expression?.length) {
        continue;
      }
      // Max HP bonuses scale a per-archetype table; their help text gives scale / 10 as the %.
      // Max endurance is in points out of 100, so 1.8 is 1.8%.
      const value =
        t.attribs[0] === "HitPoints"
          ? t.scale / 10
          : t.aspect === "Maximum" && t.attribs[0] === "Endurance"
            ? t.scale / 100
            : t.scale;
      // One template often covers several attributes (e.g. every mez): count each stat once.
      for (const stat of new Set(t.attribs.map((a: string) => bonusStat(a, t.aspect)))) {
        if (stat) {
          stats.set(stat as string, Math.abs(value));
        }
      }
    }
  }
  return [...stats.entries()].map(([stat, value]) => [stat, +value.toFixed(5)]);
}

function bonusText(power: Json): string {
  const help: string = power.display_help || "";
  // Some descriptions are the enhancement's own templated text; the name reads better.
  const text = help.includes("{") || !help ? power.display_name : help;
  return text.replace(/\s*\(PVP\)\s*$/, "");
}

// The piece a unique bonus needs slotted, from requires like
// [Crafted_Luck_of_the_Gambler_F, PowerBoostsSlotted>, 1, >=, Attuned_..., ...].
function bonusPiece(requires: string[]): string {
  const piece = requires.find((token) => /^(Crafted|Attuned|Superior)_/.test(token));
  return piece ? piece.toLowerCase() : "";
}

function setBonus(bonus: Json): string {
  const powers = bonus.auto_powers.map((name: string) => bonusPowers.get(name)).filter((p: Json) => p);
  const text = powers.map(bonusText).join("; ");
  const stats = powers.flatMap(bonusStats);
  // The bonus powers name the bonus for the rule of five: the same one counts five times at most.
  const id = bonus.auto_powers.join(",");
  return `new SetBonus(${quote(id)}, ${bonus.min_boosts}, "${bonusPiece(bonus.requires || [])}", ${quote(text)}, ${JSON.stringify(stats)})`;
}

function boostSet(set: Json): string {
  const pieces = set.boostlists.map((list: Json) => list.boosts[0].split(".")[1].toLowerCase());
  const category = toFlag(BoostsetFlag, [set.group_name]);
  // Bonuses that only apply on PvP maps are left out.
  const bonuses = (set.bonuses || [])
    .filter((bonus: Json) => !(bonus.requires || []).includes("isPVPMap?"))
    .map(setBonus);
  return `new BoostSet(${quote(set.name)}, ${quote(set.display_name)}, ${category}, "${set.rarity}", ${set.min_level}, ${set.max_level}, ${JSON.stringify(pieces)}, [${bonuses.join(", ")}])`;
}

function enhancements(): string {
  const enhs = listDirs(`${powersDir}/boosts`)
    .map(enhancement)
    .filter((x) => !!x);
  return `export const enhancements: Array<Enhancement> = [\n  ${enhs.join(",\n  ")}\n];`;
}

function boostSets(): string {
  const sets = readJson(`${powersDir}/boostsets.json`).map(boostSet);
  return `export const boostSets: Array<BoostSet> = [\n  ${sets.join(",\n  ")}\n];`;
}

// Enhancement strength by level (index 0 is level 1), up to level 55 for +5 boosters.
function strengthTables(): string {
  const { named_tables } = readJson(`${root}/tables/brute.json`);
  const rows = [...boostTables].sort().map((table) => {
    const values = named_tables[table].slice(0, 55).map((v: number) => +v.toFixed(4));
    return `  ${table}: [${values.join(", ")}],`;
  });
  return `export const strengthTables: Record<string, Array<number>> = {\n${rows.join("\n")}\n};`;
}

// Enhancement diversification: past each tier's start, only `handicap` of the extra counts.
function diversification(): string {
  const { dim_returns } = readJson(`${powersDir}/enhancement_curves.json`);
  const rows: string[] = [];
  for (const entry of dim_returns) {
    const tiers = entry.returns[0].tiers.map((t: Json) => `[${+t.start.toFixed(4)}, ${+t.handicap.toFixed(4)}]`);
    for (const type of entry.boost_types.length ? entry.boost_types : ["default"]) {
      rows.push(`  ${type}: [${tiers.join(", ")}],`);
    }
  }
  return `export const diversification: Record<string, Array<[number, number]>> = {\n${rows.join("\n")}\n};`;
}

const enhancementList = enhancements();
fs.writeFileSync(
  `src/data/enhancements.ts`,
  `\
import { BoostSet, Enhancement, SetBonus } from "../rules";
${enhancementList}

${boostSets()}

${strengthTables()}

${diversification()}
`,
);

// Builds store an enhancement as its index in this list, so it only ever grows:
// new names go on the end, and names the data drops keep their place.
function enhancementSymbols(): void {
  const path = "src/avro/enhancement.ts";
  const existing: string[] = fs.existsSync(path)
    ? [...fs.readFileSync(path, "utf8").matchAll(/^\s*"([^"]*)",?$/gm)].map((m) => m[1])
    : [""];
  const names = [...enhancementList.matchAll(/new Enhancement\("([^"]+)"/g)].map((m) => m[1]);
  const added = names.filter((name) => !existing.includes(name));
  const symbols = [...existing, ...added];
  // Written the way the formatter would (trailing comma), so regenerating doesn't churn it.
  fs.writeFileSync(
    path,
    `\
// Generated by src/rules/data.ts. A build stores each enhancement as its index here.
// Append only: reordering or removing names corrupts existing builds. Index 0 is empty.
// It started out ordered by use in real builds, so common pieces get one-byte ids.
export const enhancementSymbols: Array<string> = [
${symbols.map((name) => `  ${JSON.stringify(name)},`).join("\n")}
];
`,
  );
}
enhancementSymbols();

// Written last: powers use the effect tables defined further down.
function writeIndex() {
  const incarnateList = incarnates();
  incarnateSymbols(incarnateList);
  fs.writeFileSync(
    `src/data/index.ts`,
    `\
import {
  Archetype,
  AreaPower,
  ChainPower,
  ConePower,
  EpicPowerSet,
  IncarnatePowerSet,
  InherentPowerSet,
  PoolPowerSet,
  Power,
  PrimaryPowerSet,
  Ruleset,
  SecondaryPowerSet,
  SingleTargetPower,
  isAvailableFor,
} from "../rules";
import { boostSets, diversification, enhancements, strengthTables } from "./enhancements";

function applicable(powersets: EpicPowerSet[], archetype: string): EpicPowerSet[] {
  const isAvailable = isAvailableFor(archetype, [], []);
  return powersets.filter(
    (powerset: EpicPowerSet) => powerset._powers.some((power: Power) => isAvailable(power))
  );
}

${epics()}
${pools()}
${archetypes()}
${inherents()}
${incarnateList}
${alphaBoosts()}
${incarnateShifts()}
${powerLevels()}
${ruleset()}
`,
  );
}

writeIndex();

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
