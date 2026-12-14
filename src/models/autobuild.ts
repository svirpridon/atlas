// "Make a basic build": fills in a build around what the user picked (archetype, primary,
// secondary, and any pools, epic, powers and slotting), from what a corpus of real builds does.
// Semi-greedy: the pools and epic builds like it use most, the powers they pick most, the slot
// counts most likely together, and each power's most popular slotting, then a pass that tries
// each power's next most popular slottings and keeps the ones that make the build's numbers
// better against the archetype's builds. The statistics are made by scripts/autobuild.ts.
import { EMPTY_PICK, symbolOf } from "../avro/power.ts";
import { Build, BuildSlot, enhancementId, enhancementName } from "../avro/index.ts";
import {
  Archetype,
  EpicPowerSet,
  PoolPowerSet,
  Power,
  PowerSet,
  PrimaryPowerSet,
  Ruleset,
  SecondaryPowerSet,
  craftedName,
  kindOf,
} from "../rules";
import { checkSlotRequires, isAvailableFor } from "../rules/requires.ts";
import { Hero } from "./index.ts";
import { RULE_OF_FIVE } from "./setbonuses.ts";
import { enhancementTotals } from "./stats.ts";
import { computeTotals } from "./totals.ts";
import { MAX_SLOTS, enhancementProblem } from "./validation.ts";

// What the corpus says, as written by scripts/autobuild.ts. Keys name archetypes, powersets and
// powers by their game names; "<at>" alone counts all of an archetype's builds.
export interface BuildStats {
  // Builds of each archetype ("<at>"), and with each primary or secondary ("<at>|<set>").
  builds: Record<string, number>;
  // Builds taking each pool or epic: of an archetype ("<at>|<set>"), and over every archetype
  // ("<set>").
  sets: Record<string, number>;
  // ... with a primary or secondary ("<at>|<primary or secondary>|<set>").
  setsWith: Record<string, number>;
  // ... with another pool or epic ("<at>|<set>|<other>").
  pairs: Record<string, number>;
  // Builds picking each power, and the mean level they pick it at ("<at>|<power>"), and how many
  // over every archetype ("<power>": [count, 0]).
  picks: Record<string, [number, number]>;
  // How many builds give each power ("<power>") and kind of power ("kind:<kind>") 0 to 6 slots.
  slotCounts: Record<string, Array<number>>;
  // The most popular slottings of each size, for each power and kind: [builds, enhancement ids].
  recipes: Record<string, Array<[number, Array<number>]>>;
  // The version of each piece people slot most (attuned or crafted, boosted or not), by the
  // enhancement id of its crafted, standard version: [enhancement id, boosted].
  variants: Record<string, [number, boolean]>;
  // Each archetype's builds' numbers (see metrics): mean and spread of each.
  norms: Record<string, Norms>;
}

// ---------------------------------------------------------------- the numbers a build is judged by

export type Metrics = Record<
  "def" | "ddr" | "res" | "recharge" | "hp" | "regen" | "endNet" | "attackDmg" | "attackRech" | "attackAcc",
  number
>;
export type Norms = Record<string, [number, number]>;

const avg = (xs: Array<number>) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const TYPED = ["Smashing", "Lethal", "Fire", "Cold", "Energy", "Negative"];

export function metrics(hero: Hero): Metrics {
  const totals = computeTotals(hero, "average");
  // Attacks: the damaging primary and secondary powers, not pool attacks taken as prerequisites.
  const core = new Set([...(hero.primary?._powers ?? []), ...(hero.secondary?._powers ?? [])]);
  const attacks = hero.powers
    .filter((power) => power.damage.length > 0 && core.has(power))
    .map((power) => enhancementTotals(hero.rules, power, hero.slotsFor(power), []));
  return {
    // Positional or typed defense, whichever the build goes for.
    def: Math.max(
      avg(["Melee", "Ranged", "AoE"].map((kind) => totals.defense[kind])),
      avg(TYPED.map((kind) => totals.defense[kind])),
    ),
    ddr: totals.defenseDebuffResistance,
    res: avg([...TYPED, "Toxic", "Psionic"].map((kind) => totals.resistance[kind])),
    recharge: totals.recharge,
    hp: totals.maxHP / (hero.archetype?.limits.hit_points || 1),
    regen: totals.regeneration,
    endNet: totals.endurancePerSecond - totals.enduranceUse,
    attackDmg: avg(attacks.map((each) => each.Damage ?? 0)),
    attackRech: avg(attacks.map((each) => each.Recharge ?? 0)),
    attackAcc: avg(attacks.map((each) => each.Accuracy ?? 0)),
  };
}

// What the score counts, and how. Defense as it holds up: after a typical debuff (cut by defense
// debuff resistance), counted half toward the usual soft cap (45%) and half toward incarnate
// content's (59.5%), so defense past 45% still counts and defense that cascades away counts
// less. Regeneration's long tail squashed.
const SCORED = ["def", "res", "recharge", "hp", "regen", "endNet", "attackDmg", "attackRech", "attackAcc"] as const;
const DEBUFF = 0.1;
function shaped(m: Metrics): Metrics {
  const held = m.def - DEBUFF * (1 - m.ddr);
  return {
    ...m,
    def: 0.5 * Math.min(held, 0.45) + 0.5 * Math.min(held, 0.595),
    regen: Math.log1p(Math.max(0, m.regen)),
  };
}

// The mean and spread of each scored number among builds.
export function norms(all: Array<Metrics>): Norms {
  const out: Norms = {};
  for (const key of SCORED) {
    const xs = all.map((m) => shaped(m)[key]);
    const mean = avg(xs);
    out[key] = [mean, Math.sqrt(avg(xs.map((x) => (x - mean) ** 2))) || 1];
  }
  return out;
}

// How far above the archetype's builds a build's numbers are, in spreads, summed.
export function score(m: Metrics, n: Norms): number {
  const s = shaped(m);
  return SCORED.reduce((sum, key) => sum + (s[key] - n[key][0]) / n[key][1], 0);
}

// ---------------------------------------------------------------- corpus statistics

// A piece as people pick it: the crafted version of an attuned one, the superior version of a
// standard one (the builder slots superiors at 50). Variants say which version to slot.
export const canonicalPiece = (rules: Ruleset, name: string) => {
  const crafted = name.replace(/^attuned_/, "crafted_");
  return rules.pieceAt(rules.boosts.has(crafted) ? crafted : name, 50);
};

const share = (n: number, d: number) => (d > 0 ? n / d : 0);

class Stats {
  constructor(
    readonly rules: Ruleset,
    readonly data: BuildStats,
  ) {}
  builds = (key: string) => this.data.builds[key] ?? 0;
  sets = (key: string) => this.data.sets[key] ?? 0;
  setsWith = (key: string) => this.data.setsWith[key] ?? 0;
  pairs = (key: string) => this.data.pairs[key] ?? 0;
  taken = (key: string) => this.data.picks[key]?.[0] ?? 0;
  level = (key: string) => this.data.picks[key]?.[1];
  slotCounts = (key: string) => this.data.slotCounts[key] ?? [];
  recipes = (key: string): Array<[number, Array<string>]> =>
    (this.data.recipes[key] ?? []).map(([n, ids]) => [n, ids.map(enhancementName)]);
}

// ---------------------------------------------------------------- pools and epic

// How much builds like this one use a pool or epic: its share of the archetype's builds, of
// those with the same primary and of those with the same secondary, and how often builds with
// each set the user picked take it too.
function setScore(stats: Stats, at: Archetype, core: Array<PowerSet>, set: PowerSet, given: Array<PowerSet>) {
  const together = given.reduce(
    (sum, other) =>
      sum + share(stats.pairs(`${at.name}|${other.name}|${set.name}`), stats.sets(`${at.name}|${other.name}`)),
    0,
  );
  return (
    together +
    share(stats.sets(`${at.name}|${set.name}`), stats.builds(at.name)) +
    core.reduce(
      (sum, each) =>
        sum + share(stats.setsWith(`${at.name}|${each.name}|${set.name}`), stats.builds(`${at.name}|${each.name}`)),
      0,
    )
  );
}

// The sets the user picked, and the pools (up to four) and epic builds like this use most.
function chooseSets(stats: Stats, at: Archetype, core: Array<PowerSet>, given: Array<PowerSet>) {
  const others = [...at.powersets.values()].filter((set) => !given.includes(set));
  const rank = (sets: Array<PowerSet>) =>
    sets
      .map((set) => ({ set, score: setScore(stats, at, core, set, given) }))
      .filter(({ score }) => score > 0)
      .sort((a, b) => b.score - a.score)
      .map(({ set }) => set);
  const pools = rank(others.filter((set) => set instanceof PoolPowerSet)).slice(
    0,
    4 - given.filter((set) => set instanceof PoolPowerSet).length,
  );
  const epic = given.some((set) => set instanceof EpicPowerSet)
    ? []
    : rank(others.filter((set) => set instanceof EpicPowerSet)).slice(0, 1);
  return [...given, ...pools, ...epic];
}

// ---------------------------------------------------------------- powers

// A pool few of an archetype's builds take (Experimentation for Brutes) leans this many builds'
// worth on every archetype's use of its powers: pool powers are the same for everyone.
const SHRINK = 5;

// How much each power is used: for primary and secondary powers, the share of the archetype's
// builds with that set that pick it; for pools and epics, of those with that pool or epic.
function powerScores(stats: Stats, at: Archetype, core: Array<PowerSet>, extra: Array<PowerSet>) {
  const scores = new Map<Power, number>();
  for (const set of [...core, ...extra]) {
    const isCore = core.includes(set);
    const n = isCore ? stats.builds(`${at.name}|${set.name}`) : stats.sets(`${at.name}|${set.name}`);
    for (const power of set._powers) {
      if (power.auto_issue) {
        continue;
      }
      const taken = stats.taken(`${at.name}|${power.full_name}`);
      // A set no build has: a flat guess that favors early powers.
      let rate = n > 0 ? taken / n : 0.6 - power.available_level / 100;
      if (set instanceof PoolPowerSet) {
        const all = stats.sets(set.name);
        const prior = all > 0 ? stats.taken(power.full_name) / all : 0.3;
        rate = (taken + SHRINK * prior) / (n + SHRINK);
      }
      scores.set(power, rate);
    }
  }
  return scores;
}

// The level builds take a power at, on average (an unused one: a while after it's available).
function meanLevel(stats: Stats, at: Archetype, power: Power) {
  return stats.level(`${at.name}|${power.full_name}`) ?? power.available_level + 11;
}

// Puts the powers in picks: at each pick, the one that can go there that builds take earliest.
// Null if some power can't be placed.
function schedule(stats: Stats, at: Archetype, powers: Array<Power>, setOf: Map<Power, PowerSet>) {
  const rules = stats.rules;
  const order = [...powers].sort((a, b) => meanLevel(stats, at, a) - meanLevel(stats, at, b));
  const picks: Array<Power | null> = rules.power_levels.map(() => null);
  const placed: Array<Power> = [];
  const pools: Array<PowerSet> = [];
  rules.power_levels.forEach((level, i) => {
    const left = order.filter((power) => !placed.includes(power));
    const fits = (power: Power) => {
      const set = setOf.get(power)!;
      // The first two picks: one primary power, then one secondary power.
      if ((i === 0 && !(set instanceof PrimaryPowerSet)) || (i === 1 && !(set instanceof SecondaryPowerSet))) {
        return false;
      }
      if (power.available_level >= level) {
        return false;
      }
      if (set instanceof PoolPowerSet && !pools.includes(set) && level < rules.pool_levels[pools.length]) {
        return false;
      }
      if (set instanceof EpicPowerSet && level < rules.epic_level) {
        return false;
      }
      const tags = [...placed.map((each) => setOf.get(each)!.tag), ...placed.map((each) => each.tag), set.tag];
      return isAvailableFor(at.name, tags, placed)(power);
    };
    let choices = left.filter(fits);
    // Epic powers can only go late: once they need every pick left, nothing else goes.
    const epics = left.filter((power) => setOf.get(power) instanceof EpicPowerSet).length;
    if (epics >= rules.power_levels.length - i) {
      choices = choices.filter((power) => setOf.get(power) instanceof EpicPowerSet);
    }
    const power = choices[0];
    if (power) {
      picks[i] = power;
      placed.push(power);
      const set = setOf.get(power)!;
      if (set instanceof PoolPowerSet && !pools.includes(set)) {
        pools.push(set);
      }
    }
  });
  return placed.length === powers.length ? picks : null;
}

// The powers: the user's, a first primary and secondary power, at least one from each set the
// user picked, then the most used ones, keeping to four pools, one epic and prerequisites, and
// keeping the picks schedulable.
function choosePowers(
  stats: Stats,
  at: Archetype,
  core: Array<PowerSet>,
  givenSets: Array<PowerSet>,
  given: Array<Power>,
) {
  const setOf = new Map<Power, PowerSet>();
  for (const set of at.powersets.values()) {
    for (const power of set._powers) {
      setOf.set(power, set);
    }
  }
  const extra = chooseSets(stats, at, core, givenSets);
  const scores = powerScores(stats, at, core, extra);
  const ranked = [...scores.keys()].sort((a, b) => scores.get(b)! - scores.get(a)!);
  const chosen = [...given];
  const sets = () => new Set(chosen.map((power) => setOf.get(power)!));
  for (const set of core) {
    const first = set._powers
      .filter((power) => power.available_level === 0 && !power.auto_issue)
      .sort((a, b) => (scores.get(b) ?? 0) - (scores.get(a) ?? 0));
    if (first[0] && !first.some((power) => chosen.includes(power))) {
      chosen.push(first[0]);
    }
  }
  const allowed = (power: Power) => {
    if (chosen.includes(power)) {
      return false;
    }
    const set = setOf.get(power)!;
    const have = sets();
    if (!have.has(set)) {
      if (set instanceof PoolPowerSet && [...have].filter((each) => each instanceof PoolPowerSet).length >= 4) {
        return false;
      }
      if (set instanceof EpicPowerSet && [...have].some((each) => each instanceof EpicPowerSet)) {
        return false;
      }
    }
    const tags = [...[...core, ...have, set].map((each) => each.tag), ...chosen.map((each) => each.tag)];
    return isAvailableFor(at.name, tags, chosen)(power) && schedule(stats, at, [...chosen, power], setOf) !== null;
  };
  for (const set of givenSets) {
    const best = sets().has(set) ? undefined : ranked.find((power) => setOf.get(power) === set && allowed(power));
    if (best) {
      chosen.push(best);
    }
  }
  while (chosen.length < stats.rules.power_levels.length) {
    const pick = ranked.find(allowed);
    if (!pick) {
      break;
    }
    chosen.push(pick);
  }
  return { chosen, setOf };
}

// ---------------------------------------------------------------- slot counts

// How likely each slot count (0 to 6) is for a power: its own builds', leaning on its kind's.
function slotCountLogP(stats: Stats, power: Power): Array<number> {
  const own = stats.slotCounts(power.full_name);
  const kind = stats.slotCounts(`kind:${kindOf(power)}`);
  const nOwn = own.reduce((a, b) => a + b, 0);
  const nKind = kind.reduce((a, b) => a + b, 0);
  const BETA = 3;
  return Array.from({ length: MAX_SLOTS + 1 }, (_, n) => {
    const fromKind = nKind ? ((kind[n] ?? 0) + 0.1) / (nKind + 0.7) : 1 / (MAX_SLOTS + 1);
    return Math.log(((own[n] ?? 0) + BETA * fromKind) / (nOwn + BETA));
  });
}

// The most likely slot counts together, using every added slot (or as many as fit). A power
// taken late can only have slots granted from its level on: going from the latest power down,
// the slots added so far can't pass the grants at or after its level. Dynamic programming over
// powers and slots used.
function chooseSlotCounts(
  stats: Stats,
  unordered: Array<Power>,
  levels: Map<Power, number>,
  banned: Map<Power, Set<number>>,
) {
  const rules = stats.rules;
  const budget = rules.slot_levels.length;
  const powers = [...unordered].sort((a, b) => levels.get(b)! - levels.get(a)!);
  const room = powers.map((power) => rules.slot_levels.filter((level) => level >= levels.get(power)!).length);
  const values = powers.map((power) => slotCountLogP(stats, power));
  // best[i][b]: the best value for the first i powers using b added slots; choice: its count.
  const best = Array.from({ length: powers.length + 1 }, () => new Array<number>(budget + 1).fill(-Infinity));
  const choice = Array.from({ length: powers.length + 1 }, () => new Array<number>(budget + 1).fill(-1));
  best[0][0] = 0;
  for (let i = 0; i < powers.length; i++) {
    for (let b = 0; b <= budget; b++) {
      if (best[i][b] === -Infinity) {
        continue;
      }
      for (let n = 0; n <= MAX_SLOTS; n++) {
        const next = b + Math.max(0, n - 1);
        if (banned.get(powers[i])?.has(n) || next > room[i]) {
          continue;
        }
        const value = best[i][b] + values[i][n];
        if (value > best[i + 1][next]) {
          best[i + 1][next] = value;
          choice[i + 1][next] = n;
        }
      }
    }
  }
  let b = budget;
  while (b > 0 && best[powers.length][b] === -Infinity) {
    b--;
  }
  const counts = new Map<Power, number>();
  for (let i = powers.length; i > 0; i--) {
    const n = Math.max(0, choice[i][b]);
    counts.set(powers[i - 1], n);
    b -= Math.max(0, n - 1);
  }
  return counts;
}

// ---------------------------------------------------------------- slotting

// What's slotted so far, for the rules slottings must keep: unique pieces, and set bonuses
// (the same one counts at most five times).
class Ledger {
  readonly unique = new Set<string>();
  readonly bonuses = new Map<string, number>();
}

// The set bonuses a slotting earns, and whether each is its set's biggest one there.
function bonusesOf(rules: Ruleset, pieces: Array<string>) {
  const bySet = new Map<string, Array<string>>();
  for (const name of pieces) {
    const set = rules.setOf.get(name);
    if (set) {
      bySet.set(set.name, [...(bySet.get(set.name) ?? []), name]);
    }
  }
  const out: Array<{ id: string; top: boolean }> = [];
  for (const names of bySet.values()) {
    const set = rules.setOf.get(names[0])!;
    const earned = set.bonuses.filter((bonus) => bonus.id && !bonus.piece && bonus.min_boosts <= names.length);
    const top = Math.max(0, ...earned.map((bonus) => bonus.min_boosts));
    out.push(...earned.map((bonus) => ({ id: bonus.id, top: bonus.min_boosts === top })));
    for (const bonus of set.bonuses) {
      if (bonus.id && bonus.piece && names.some((name) => craftedName(name) === craftedName(bonus.piece))) {
        out.push({ id: bonus.id, top: true });
      }
    }
  }
  return out;
}

function fits(rules: Ruleset, at: Archetype, power: Power, pieces: Array<string>, ledger: Ledger): boolean {
  const seen = new Set<string>();
  for (const name of pieces) {
    const enhancement = rules.boosts.get(name);
    if (!enhancement || enhancementProblem(rules, power, enhancement)) {
      return false;
    }
    if (rules.setOf.has(craftedName(name))) {
      if (seen.has(craftedName(name))) {
        return false;
      }
      seen.add(craftedName(name));
    }
    if (
      enhancement.slot_requires &&
      checkSlotRequires(enhancement.slot_requires, {
        archetype: at.name,
        level: 50,
        slotted: (piece) => (ledger.unique.has(piece) ? 1 : 0),
      }).length
    ) {
      return false;
    }
  }
  return bonusesOf(rules, pieces).every(({ id, top }) => !top || (ledger.bonuses.get(id) ?? 0) < RULE_OF_FIVE);
}

function commit(rules: Ruleset, pieces: Array<string>, ledger: Ledger) {
  for (const name of pieces) {
    if (rules.boosts.get(name)?.slot_requires) {
      ledger.unique.add(name);
    }
  }
  for (const { id } of bonusesOf(rules, pieces)) {
    ledger.bonuses.set(id, (ledger.bonuses.get(id) ?? 0) + 1);
  }
}

interface Candidate {
  pieces: Array<string>;
  share: number;
  // From the power's kind, not the power: no build slots the power this way.
  fromKind: boolean;
}

// The slottings of a size for a power, most popular first: its own, then its kind's.
function candidates(stats: Stats, power: Power, size: number): Array<Candidate> {
  const out: Array<Candidate> = [];
  for (const [key, fromKind] of [
    [power.full_name, false],
    [`kind:${kindOf(power)}`, true],
  ] as const) {
    // Slotted builds, for each slotting's share.
    const slotted = stats.slotCounts(key).reduce((sum, n, i) => sum + (i > 0 ? n : 0), 0);
    for (const [n, pieces] of stats.recipes(key)) {
      if (pieces.length === size) {
        out.push({ pieces, share: share(n, slotted), fromKind });
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------- the whole build

// Whether there's a build to fill in: a primary and secondary that can go together.
export function canAutoBuild(hero: Hero): boolean {
  const core = [hero.primary, hero.secondary];
  return core.every((set) => set && !hero.validation.powersets.has(set));
}

// Tries in the stat-aware pass: each power's next most popular slottings, and passes.
const ALTERNATIVES = 5;
const PASSES = 2;

// The build filled in around the hero's archetype, primary and secondary, and what else it has:
// its pools and epic, powers (which may move to other picks) and slotting (kept as it is). Null
// without an archetype, primary and secondary, or with ones that can't go together.
export function autoBuild(rules: Ruleset, data: BuildStats, hero: Hero): Build | null {
  const at = hero.archetype;
  const primary = hero.primary;
  const secondary = hero.secondary;
  if (!at || !canAutoBuild(hero) || !primary || !secondary) {
    return null;
  }
  const stats = new Stats(rules, data);
  const core = [primary, secondary];
  const givenSets = hero.powersets.filter((set) => !core.includes(set));
  const { chosen, setOf } = choosePowers(stats, at, core, givenSets, hero.powers);
  const picks = schedule(stats, at, chosen, setOf) ?? hero.picks;
  const powers = [...picks.filter((power) => power !== null), ...hero.inherents];

  // Powers the user slotted keep their slotting: as it is in the build, and as the pieces people
  // pick for the rules slottings keep.
  const pinned = new Map<Power, Array<BuildSlot>>();
  for (const power of powers) {
    const slots = hero.slotsFor(power).filter((slot) => slot.enhancement);
    if (slots.length) {
      pinned.set(
        power,
        slots.map((slot) => slot.serialize()),
      );
    }
  }
  const pinnedPieces = (power: Power) =>
    hero.slotsFor(power).map((slot) => canonicalPiece(rules, slot.enhancement!.name));

  const levels = new Map<Power, number>(hero.inherents.map((power) => [power, 1]));
  picks.forEach((power, i) => power && levels.set(power, rules.power_levels[i]));
  const banned = new Map<Power, Set<number>>();
  for (const [power, slots] of pinned) {
    banned.set(power, new Set([...Array(MAX_SLOTS + 1).keys()].filter((n) => n !== slots.length)));
  }
  let counts = chooseSlotCounts(stats, powers, levels, banned);

  // Each power's most popular slotting of its size that keeps to the rules, the powers whose
  // favorite is most popular first. A power with none gives up that count and the counts are
  // chosen again.
  const recipes = new Map<Power, Array<string>>();
  const ledgerWithout = (skip?: Power) => {
    const ledger = new Ledger();
    for (const [power, pieces] of recipes) {
      if (power !== skip) {
        commit(rules, pieces, ledger);
      }
    }
    return ledger;
  };
  for (let round = 0; round < 10; round++) {
    recipes.clear();
    const ledger = new Ledger();
    for (const power of pinned.keys()) {
      recipes.set(power, pinnedPieces(power));
      commit(rules, recipes.get(power)!, ledger);
    }
    const favorite = (power: Power) => candidates(stats, power, counts.get(power)!)[0]?.share ?? 0;
    const failed: Array<Power> = [];
    for (const power of [...powers].sort((a, b) => favorite(b) - favorite(a))) {
      if (pinned.has(power)) {
        continue;
      }
      const n = counts.get(power)!;
      const pick = n
        ? candidates(stats, power, n).find((each) => fits(rules, at, power, each.pieces, ledger))
        : undefined;
      if (n && !pick) {
        failed.push(power);
        continue;
      }
      recipes.set(power, pick?.pieces ?? []);
      commit(rules, recipes.get(power)!, ledger);
    }
    if (!failed.length) {
      break;
    }
    for (const power of failed) {
      banned.set(power, new Set([...(banned.get(power) ?? []), counts.get(power)!]));
    }
    counts = chooseSlotCounts(stats, powers, levels, banned);
  }

  // Each piece as people most often slot it.
  const variant = (piece: string): [string, boolean] => {
    const [id, boosted] = data.variants[enhancementId(piece)] ?? [enhancementId(piece), false];
    return [enhancementName(id) || piece, boosted];
  };
  const sets = [...new Set(picks.filter((power) => power !== null).map((power) => setOf.get(power)!))];
  const toBuild = (): Build => ({
    ...hero.serialize(),
    powersets: [...core, ...sets.filter((set) => !core.includes(set))].map((set) => set.name),
    powers: picks.map((power) => (power ? symbolOf(power) : EMPTY_PICK)),
    slots: powers.flatMap(
      (power) =>
        pinned.get(power) ??
        (recipes.get(power) ?? []).map((piece) => {
          const [name, boosted] = variant(piece);
          return { power: symbolOf(power), enhancement: enhancementId(name), boosted };
        }),
    ),
  });

  // The stat-aware pass: for each power, try its next most popular slottings of the same size
  // and keep the one that scores best. Only the power's own slottings when it has any: ones
  // popular for powers like it can game the numbers (two Decimation pieces in Hasten).
  const atNorms = data.norms[at.name];
  if (atNorms) {
    const scoreOf = () => score(metrics(new Hero(rules, toBuild())), atNorms);
    let best = scoreOf();
    for (let pass = 0; pass < PASSES; pass++) {
      let improved = false;
      for (const power of powers) {
        const current = recipes.get(power) ?? [];
        if (!current.length || pinned.has(power)) {
          continue;
        }
        const ledger = ledgerWithout(power);
        const all = candidates(stats, power, current.length);
        const own = all.filter((each) => !each.fromKind);
        for (const { pieces } of (own.length ? own : all).slice(0, ALTERNATIVES)) {
          if (pieces.join() === recipes.get(power)!.join() || !fits(rules, at, power, pieces, ledger)) {
            continue;
          }
          const before = recipes.get(power)!;
          recipes.set(power, pieces);
          const value = scoreOf();
          if (value > best + 1e-9) {
            best = value;
            improved = true;
          } else {
            recipes.set(power, before);
          }
        }
      }
      if (!improved) {
        break;
      }
    }
  }

  // The rule of five as the build counts it: in build order, which the slotting above doesn't
  // know, with the smaller bonuses under a set's biggest counting too. A power whose set would
  // add no bonus takes its next most popular slotting that leaves fewer powers flagged; failing
  // that, one of the powers giving the same bonuses does.
  const pastFive = () => {
    const flagged = new Set<Power>();
    for (const [slot, problems] of new Hero(rules, toBuild()).validation.slots) {
      if (problems.some((problem) => problem.startsWith("Rule of five"))) {
        flagged.add(slot.power);
      }
    }
    return flagged;
  };
  for (let round = 0; round < 5; round++) {
    const flagged = pastFive();
    if (!flagged.size) {
      break;
    }
    const bonusIds = (power: Power) => new Set(bonusesOf(rules, recipes.get(power) ?? []).map(({ id }) => id));
    for (const power of flagged) {
      const ids = bonusIds(power);
      const suspects = [
        power,
        ...powers.filter((other) => other !== power && [...bonusIds(other)].some((id) => ids.has(id))),
      ];
      const fixed = suspects.some((suspect) => {
        const current = recipes.get(suspect);
        if (!current?.length || pinned.has(suspect)) {
          return false;
        }
        const before = pastFive().size;
        const ledger = ledgerWithout(suspect);
        const all = candidates(stats, suspect, current.length);
        for (const { pieces } of [...all.filter((each) => !each.fromKind), ...all.filter((each) => each.fromKind)]) {
          if (pieces.join() === current.join() || !fits(rules, at, suspect, pieces, ledger)) {
            continue;
          }
          recipes.set(suspect, pieces);
          if (pastFive().size < before) {
            return true;
          }
          recipes.set(suspect, current);
        }
        return false;
      });
      if (fixed) {
        break;
      }
    }
  }
  return toBuild();
}
