import { Power, PowerType } from "../rules";
import type { Hero } from "./index.ts";
import { buildPowers } from "./setbonuses.ts";
import { enhancementTotals, powerHitChance, powerStats, procChance } from "./stats.ts";
import { Totals, globalBuffs } from "./totals.ts";

// Attack chains: the order to use the build's attacks in for the most damage a second, on
// one foe and on a crowd big enough to fill every area attack. Damage auras that are on add
// their damage alongside; what lowers foes' resistance (Disruption Aura, Achilles' Heel) and
// what speeds the character up for a while (Force Feedback) count as they come and go.

// The server checks for the next power every tick, so a power takes its activation rounded
// up to ticks, and one tick more ("arcanatime").
const TICK = 0.132;
export const arcanatime = (activation: number) => (Math.ceil(activation / TICK - 1e-9) + 1) * TICK;

// A crowd's size: areas with no cap of their own (255) hit this many, like the biggest capped ones.
const CROWD = 16;

// The foes chains are rated against. One foe has some resistance to all damage, like the
// Rikti Pylons that damage is commonly measured on; a crowd has none.
export const SINGLE_RESISTANCE = 0.2;

// The purple patch: how much of an attack's damage and debuffs work on foes this many levels
// above the character, after level shifts (below them, more).
const COMBAT_MODIFIER: Record<number, number> = {
  [-4]: 1.44,
  [-3]: 1.33,
  [-2]: 1.22,
  [-1]: 1.11,
  0: 1,
  1: 0.9,
  2: 0.8,
  3: 0.65,
  4: 0.48,
  5: 0.3,
  6: 0.15,
  7: 0.08,
};
export const combatModifier = (levels: number) => COMBAT_MODIFIER[Math.min(7, Math.max(-4, Math.round(levels)))];

// How long chains are run for, in seconds, after the slowest attack has come round once.
// A slow attack used once more or less at the ends of the run shifts the result by its
// share of the run: the final count runs long, and the search, which runs thousands of
// times, long enough to rank orders.
const WINDOW = 1200;
const SEARCH_PERIODS = 4;
const MIN_SEARCH = 60;
const MAX_SEARCH = 180;
// Slow attacks are weighed over this long at least.
const SLOW_WINDOW = 600;
// The most casts in a chain: more than this is too much to remember while playing.
export const LONGEST_CHAIN = 8;
// Attacks that take this long to recharge can be used whenever they're up, outside the chain.
export const SLOW_ATTACK = 30;
// How many of the attacks, the best first, a chain is made from.
const CANDIDATES = 8;

export interface ChainPart {
  power: Power;
  // Damage a second it adds, and how often it's used.
  dps: number;
  perMinute: number;
}

// One attack's own numbers against the chain's foes, whether the chain uses it or not.
export interface AttackFigures {
  power: Power;
  // Damage a use does (to all it hits), counting the chance to hit, the purple patch, the
  // foes' resistance and damage auras' debuffs that are on.
  damage: number;
  // Seconds a use takes (its activation in server ticks), and from one use to the next
  // when it's used whenever it's up (that and its recharge).
  cast: number;
  cycle: number;
}

export interface Chain {
  dps: number;
  // Every attack in the build, most damage first.
  everyAttack: Array<AttackFigures>;
  // The attacks it uses, most damage first, and damage auras that are on.
  attacks: Array<ChainPart>;
  auras: Array<ChainPart>;
  // The chain, cast over and over, and the slower attacks used whenever they're up.
  sequence: Array<Power>;
  whenUp: Array<Power>;
  // Seconds a lap of the chain takes, with the attacks used when up and any waits.
  lap: number;
  // Share of the time spent waiting for something to recharge.
  idle: number;
  // On average over the chain: foes' resistance taken away (all damage types alike, after
  // the purple patch), and recharge from procs like Force Feedback.
  debuff: number;
  procRecharge: number;
}

// Something a use of an attack has a chance to start, for some seconds: a debuff on the foes
// (damage types and its size), or recharge for the character. One from the same source
// replaces itself rather than stacking.
export interface Effect {
  source: string;
  kinds: Array<string> | null;
  value: number;
  seconds: number;
  chance: number;
}

export interface Attack {
  power: Power;
  // Damage a use does to all it hits, by type, counting the chance to hit and the purple
  // patch, before the foes' resistance.
  byType: Record<string, number>;
  damage: number;
  cast: number;
  // Its recharge time, the recharge it has from its slotting and the build, and the cap.
  recharge: number;
  speed: number;
  effects: Array<Effect>;
}

export interface Foes {
  resistance: number;
  // Resistance taken away all the time (damage auras that are on), by damage type.
  debuffs: Record<string, number>;
  rechargeCap: number;
}

const NO_FOES: Foes = { resistance: 0, debuffs: {}, rechargeCap: Infinity };

const total = (byType: Record<string, number>) => Object.values(byType).reduce((sum, value) => sum + value, 0);

// The effects in play: for each source, its starts still lasting, as [start, end, chance].
// The chance a source is running at a time is one less the chance none of them do.
function chanceAt(started: Array<[number, number, number]>, at: number): number {
  let none = 1;
  let kept = 0;
  for (const entry of started) {
    if (entry[1] > at) {
      started[kept++] = entry;
      if (entry[0] <= at) {
        none *= 1 - entry[2];
      }
    }
  }
  started.length = kept;
  return 1 - none;
}

// Uses the attacks in priority order: whenever the character is free, the first one that's
// ready, or the first to come ready. Counts what's done after a settling time. Each hit lands
// with the foes' resistance less the debuffs likely running then; each recharge runs at the
// speed the recharge procs likely running when it starts give.
// What a run needs worked out once for a set of attacks: sources by index, what each attack
// starts, and for each attack and damage type it does, the debuffs that lower it.
function prepare(attacks: Array<Attack>, foes: Foes) {
  const sourceIndex = new Map<string, number>();
  const sources: Array<Effect> = [];
  for (const attack of attacks) {
    for (const effect of attack.effects) {
      if (!sourceIndex.has(effect.source)) {
        sourceIndex.set(effect.source, sources.length);
        sources.push(effect);
      }
    }
  }
  const debuffSources = sources.map((_, i) => i).filter((i) => sources[i].kinds);
  return {
    attacks,
    foes,
    sources,
    starts: attacks.map((attack) => attack.effects.map((effect) => sourceIndex.get(effect.source)!)),
    debuffSources,
    boostSources: sources.map((_, i) => i).filter((i) => !sources[i].kinds),
    lines: attacks.map((attack) =>
      Object.entries(attack.byType).map(([type, value]) => ({
        value,
        base: 1 - foes.resistance + (foes.debuffs[type] ?? 0),
        debuffs: debuffSources.filter((i) => sources[i].kinds!.includes(type)),
      })),
    ),
    totals: attacks.map((attack) => total(attack.byType)),
  };
}
type Prepared = ReturnType<typeof prepare>;

// How a chain is played: its casts in turn, over and over, and before each, any of the
// attacks used when they're up that is.
export interface Plan {
  cycle: Array<number>;
  whenUp: Array<number>;
}

export function run(
  attacks: Array<Attack> | Prepared,
  plan: Plan,
  settle: number,
  window: number,
  foes: Foes = NO_FOES,
) {
  const prepared = Array.isArray(attacks) ? prepare(attacks, foes) : attacks;
  const { sources, starts, debuffSources, boostSources, lines, totals } = prepared;
  ({ foes } = prepared);
  const list = prepared.attacks;
  const n = list.length;
  const ready = new Array<number>(n).fill(0);
  const casts = new Array<number>(n).fill(0);
  const dealt = new Array<number>(n).fill(0);
  const { cycle, whenUp } = plan;
  let position = 0;
  let chainCasts = 0;
  const started = sources.map((): Array<[number, number, number]> => []);
  const chances = new Array<number>(sources.length).fill(0);
  let damage = 0;
  let waited = 0;
  let debuffSum = 0;
  let boostSum = 0;
  let samples = 0;
  let t = 0;
  const end = settle + window;
  while (t < end && cycle.length) {
    // An attack used when it's up, if one is; else the chain's next, once it's ready.
    let next = -1;
    let soonest = ready[cycle[position]];
    for (const i of whenUp) {
      if (ready[i] <= t + 1e-9) {
        next = i;
        break;
      }
      soonest = Math.min(soonest, ready[i]);
    }
    const inChain = next < 0;
    if (inChain && ready[cycle[position]] <= t + 1e-9) {
      next = cycle[position];
    }
    if (next < 0) {
      if (soonest >= end) {
        if (t >= settle) {
          waited += end - t;
        }
        break;
      }
      if (t >= settle) {
        waited += soonest - t;
      }
      t = soonest;
      continue;
    }
    if (inChain) {
      position = (position + 1) % cycle.length;
      if (t >= settle) {
        chainCasts++;
      }
    }
    const attack = list[next];
    const lands = t + attack.cast;
    for (const i of debuffSources) {
      chances[i] = started[i].length ? chanceAt(started[i], lands) : 0;
    }
    if (t >= settle) {
      // What the hit does: each damage type against the resistance left.
      let hit = 0;
      let average = 0;
      for (const line of lines[next]) {
        let debuff = 0;
        for (const i of line.debuffs) {
          debuff += sources[i].value * chances[i];
        }
        hit += line.value * (line.base + debuff);
        average += debuff * line.value;
      }
      damage += hit;
      dealt[next] += hit;
      casts[next]++;
      debuffSum += totals[next] ? average / totals[next] : 0;
      samples++;
    }
    attack.effects.forEach((effect, e) =>
      started[starts[next][e]].push([lands, lands + effect.seconds, effect.chance]),
    );
    let boost = 0;
    for (const i of boostSources) {
      boost += sources[i].value * chanceAt(started[i], lands);
    }
    if (t >= settle) {
      boostSum += boost;
    }
    t = lands;
    ready[next] = t + attack.recharge / Math.min(attack.speed + boost, foes.rechargeCap);
  }
  return {
    dps: damage / window,
    casts,
    dealt,
    idle: waited / window,
    // The time a lap of the chain takes, counting waits and the attacks used when up.
    lap: chainCasts ? (window * cycle.length) / chainCasts : 0,
    debuff: samples ? debuffSum / samples : 0,
    boost: samples ? boostSum / samples : 0,
  };
}

// The best chain found. First the chain itself, from the attacks that aren't slow: from a
// few starting chains (the best three and five by damage a second of casting), each cast is
// tried as each of the best attacks, left out, and a cast of each put in at each place, and
// two casts are swapped, while that does better. Then each slow attack is tried as used
// when it's up, over a run long enough for them to come round several times.
export function bestPlan(attacks: Array<Attack>, foes: Foes = NO_FOES): Plan {
  const prepared = prepare(attacks, foes);
  const period = (i: number) => attacks[i].cast + attacks[i].recharge / attacks[i].speed;
  const all = attacks.map((_, i) => i);
  const ranked = [...all].sort((a, b) => attacks[b].damage / attacks[b].cast - attacks[a].damage / attacks[a].cast);
  const slow = ranked.filter((i) => attacks[i].recharge >= SLOW_ATTACK);
  const fast = slow.length < ranked.length ? ranked.filter((i) => !slow.includes(i)) : ranked;
  // Chains are made of the attacks doing the most damage a second of casting: the rest
  // only fill waits the best of them fill as well.
  const pool = fast.slice(0, CANDIDATES);
  const settle = Math.max(0, ...pool.map(period));
  const window = Math.min(MAX_SEARCH, Math.max(MIN_SEARCH, SEARCH_PERIODS * settle));
  const score = (cycle: Array<number>) => run(prepared, { cycle, whenUp: [] }, settle, window).dps;

  let best: Array<number> = [];
  let bestScore = -1;
  for (const size of [3, 5]) {
    if (size > 3 && size > pool.length) {
      continue;
    }
    let cycle = pool.slice(0, size);
    let value = score(cycle);
    for (let improved = true; improved;) {
      improved = false;
      const tries: Array<Array<number>> = [];
      for (let at = 0; at < cycle.length; at++) {
        for (const i of pool) {
          if (i !== cycle[at]) {
            tries.push(cycle.with(at, i));
          }
        }
        if (cycle.length > 1) {
          tries.push(cycle.toSpliced(at, 1));
        }
        for (let other = at + 1; other < cycle.length; other++) {
          tries.push(cycle.with(at, cycle[other]).with(other, cycle[at]));
        }
      }
      if (cycle.length < LONGEST_CHAIN) {
        for (let at = 0; at <= cycle.length; at++) {
          for (const i of pool) {
            tries.push(cycle.toSpliced(at, 0, i));
          }
        }
      }
      for (const each of tries) {
        const next = score(each);
        if (next > value + 1e-9) {
          cycle = each;
          value = next;
          improved = true;
        }
      }
    }
    if (value > bestScore) {
      best = cycle;
      bestScore = value;
    }
  }

  const longest = Math.max(settle, ...slow.map(period));
  const long = Math.max(SLOW_WINDOW, SEARCH_PERIODS * longest);
  // Slow attacks fill waits the chain may have had a filler for: with them, casts are tried
  // left out, and slow attacks taken out and put back, while that does better.
  let plan: Plan = { cycle: best, whenUp: [] };
  let value = run(prepared, plan, longest, long).dps;
  for (let improved = true; improved;) {
    improved = false;
    const tries: Array<Plan> = [
      ...slow
        .filter((i) => !plan.cycle.includes(i))
        .map((i) => ({
          cycle: plan.cycle,
          whenUp: plan.whenUp.includes(i)
            ? plan.whenUp.filter((each) => each !== i)
            : slow.filter((each) => each === i || plan.whenUp.includes(each)),
        })),
      ...(plan.cycle.length > 1 ? plan.cycle.map((_, at) => ({ ...plan, cycle: plan.cycle.toSpliced(at, 1) })) : []),
    ];
    for (const next of tries) {
      const nextValue = run(prepared, next, longest, long).dps;
      if (nextValue > value + 1e-9) {
        plan = next;
        value = nextValue;
        improved = true;
      }
    }
  }
  return plan;
}

function chain(hero: Hero, totals: Totals, crowd: boolean): Chain {
  const archetype = hero.archetype!;
  const buffs = globalBuffs(totals);
  const level = combatModifier(totals.target.level - totals.levelShift);
  const foesHit = (power: Power) => (crowd ? Math.min(power.max_targets, CROWD) : 1);
  // In a crowd, an effect on the foes an attack hits reaches that share of the crowd.
  const reach = (power: Power) => foesHit(power) / (crowd ? CROWD : 1);

  // A power's damage to all it hits, by type, and its chance to hit.
  const damageOf = (power: Power) => {
    const slots = hero.slotsFor(power);
    const stats = powerStats(hero.rules, archetype, power, slots, buffs, hero.alphaBoosts);
    const hit = powerHitChance(hero.rules, power, slots, buffs, hero.alphaBoosts) ?? 1;
    const byType: Record<string, number> = {};
    for (const stat of stats) {
      const type = stat.label.match(/^(.*) damage$/)?.[1];
      if (type && type !== "Total") {
        byType[type] = stat.total * hit * foesHit(power) * level;
      }
    }
    return { byType, hit };
  };

  const powers = buildPowers(hero);
  const attacks: Array<Attack> = powers
    .filter((power) => power.type === PowerType.Click && power.damage.length > 0)
    .map((power) => {
      const slots = hero.slotsFor(power);
      const slotted = enhancementTotals(hero.rules, power, slots, hero.alphaBoosts).Recharge ?? 0;
      const { byType, hit } = damageOf(power);
      const effects: Array<Effect> = power.debuffs.map(([kinds, table, scale, seconds, chance]) => ({
        source: power.full_name,
        kinds,
        value: (archetype.tables[table] ?? 0) * scale * level,
        seconds,
        chance: hit * chance * reach(power),
      }));
      for (const slot of slots) {
        const piece = slot.enhancement;
        for (const [kinds, table, scale, seconds, ppm] of piece?.debuffs ?? []) {
          effects.push({
            source: piece!.display_name.split(":")[0],
            kinds,
            value: (archetype.tables[table] ?? 0) * scale * level,
            seconds,
            chance: hit * procChance(power, ppm, 1, slotted) * reach(power),
          });
        }
        for (const [stat, value, seconds, ppm] of piece?.buffs ?? []) {
          if (stat === "Recharge") {
            // It goes off if any foe hit sets it off.
            const each = hit * procChance(power, ppm, 1, slotted);
            effects.push({
              source: piece!.display_name.split(":")[0],
              kinds: null,
              value,
              seconds,
              chance: 1 - (1 - each) ** foesHit(power),
            });
          }
        }
      }
      return {
        power,
        byType,
        damage: total(byType) * (1 - (crowd ? 0 : SINGLE_RESISTANCE)),
        cast: arcanatime(power.activation_time),
        recharge: power.recharge_time,
        speed: 1 + slotted + totals.recharge,
        effects,
      };
    })
    .filter((attack) => attack.damage > 0);

  // Damage auras and debuff auras that are on: what they do all the time.
  const on = powers.filter((power) => power.type !== PowerType.Click && hero.isOn(power) && power.activate_period > 0);
  const constant: Record<string, number> = {};
  for (const power of on) {
    const { hit } = damageOf(power);
    for (const [kinds, table, scale, , chance] of power.debuffs) {
      for (const kind of kinds) {
        constant[kind] =
          (constant[kind] ?? 0) + (archetype.tables[table] ?? 0) * scale * level * hit * chance * reach(power);
      }
    }
  }
  const foes: Foes = {
    resistance: crowd ? 0 : SINGLE_RESISTANCE,
    debuffs: constant,
    rechargeCap: archetype.limits.recharge_cap,
  };

  const longest = Math.max(0, ...attacks.map((attack) => attack.cast + attack.recharge / attack.speed));
  const window = Math.max(WINDOW, SEARCH_PERIODS * longest);
  const all = attacks.map((_, i) => i);
  const plan = bestPlan(attacks, foes);
  const result = run(attacks, plan, longest, window, foes);
  // Shown from its hardest-hitting cast.
  const first = plan.cycle.reduce(
    (best, each, i) => (attacks[each].damage > attacks[plan.cycle[best]].damage ? i : best),
    0,
  );
  const cycle = [...plan.cycle.slice(first), ...plan.cycle.slice(0, first)];
  const parts = all
    .map((i) => ({
      power: attacks[i].power,
      dps: result.dealt[i] / window,
      perMinute: (result.casts[i] * 60) / window,
    }))
    .filter((part) => part.perMinute > 0)
    .sort((a, b) => b.dps - a.dps);
  // Auras' damage meets the auras' own debuffs and, on average, the attacks'.
  const auras = on
    .map((power) => {
      const { byType } = damageOf(power);
      const each = Object.entries(byType).reduce(
        (sum, [type, value]) => sum + value * (1 - foes.resistance + (constant[type] ?? 0) + result.debuff),
        0,
      );
      return { power, dps: each / power.activate_period, perMinute: 60 / power.activate_period };
    })
    .filter((aura) => aura.dps > 0);
  const always = Object.values(constant);
  const everyAttack = attacks
    .map(({ power, byType, cast, recharge, speed }) => ({
      power,
      damage: Object.entries(byType).reduce(
        (sum, [type, value]) => sum + value * (1 - foes.resistance + (constant[type] ?? 0)),
        0,
      ),
      cast,
      cycle: cast + recharge / Math.min(speed, foes.rechargeCap),
    }))
    .sort((a, b) => b.damage - a.damage);
  return {
    dps: result.dps + auras.reduce((sum, aura) => sum + aura.dps, 0),
    everyAttack,
    attacks: parts,
    auras,
    sequence: cycle.map((i) => attacks[i].power),
    whenUp: plan.whenUp.map((i) => attacks[i].power),
    lap: result.lap,
    idle: result.idle,
    debuff: (always.length ? Math.min(...always) : 0) + result.debuff,
    procRecharge: result.boost,
  };
}

// The build's single-target and area attack chains, or null without an archetype.
export function attackChains(hero: Hero, totals: Totals): { single: Chain; area: Chain } | null {
  if (!hero.archetype) {
    return null;
  }
  return { single: chain(hero, totals, false), area: chain(hero, totals, true) };
}
