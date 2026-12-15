import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { symbolOf } from "../avro/power.ts";
import { ruleset } from "../data/index.ts";
import { Power } from "../rules";
import {
  Attack,
  SINGLE_RESISTANCE,
  arcanatime,
  attackChains,
  bestPlan,
  combatModifier,
  LONGEST_CHAIN,
  run,
} from "./chains.ts";
import { Hero } from "./index.ts";
import { computeTotals } from "./totals.ts";

const near = (actual: number, expected: number, digits = 6) =>
  assert.ok(Math.abs(actual - expected) < 0.5 * 10 ** -digits, `${actual} isn't ${expected}`);
const attack = (damage: number, cast: number, recharge: number, effects: Attack["effects"] = []): Attack => ({
  power: {} as Power,
  byType: { Smashing: damage },
  damage,
  cast,
  recharge,
  speed: 1,
  effects,
});

describe("attack chains", () => {
  it("take a power's activation rounded up to server ticks, and a tick more", () => {
    near(arcanatime(1), 9 * 0.132);
    near(arcanatime(1.188 - 0.132), 9 * 0.132);
  });

  it("wait when nothing is ready", () => {
    const result = run([attack(100, 1, 1)], { cycle: [0], whenUp: [] }, 10, 100);
    near(result.dps, 50, 3);
    near(result.idle, 0.5, 3);
  });

  it("fill the wait for a big attack with a small one", () => {
    const attacks = [attack(10, 1, 0), attack(100, 1, 3)];
    const plan = bestPlan(attacks);
    // The big one every 4 seconds, the small one in the 3 between.
    assert.deepEqual(plan.cycle.toSorted(), [0, 0, 0, 1]);
    const result = run(attacks, plan, 10, 120);
    near(result.dps, (100 + 3 * 10) / 4, 3);
    near(result.lap, 4, 3);
  });

  it("keep to a chain of at most 8 casts, and use slow attacks when they're up", () => {
    // A filler, a strong attack ready every 3 seconds, and a nuke every 30.
    const attacks = [attack(10, 1, 0), attack(100, 1, 2), attack(1000, 1, 30)];
    const plan = bestPlan(attacks);
    assert.ok(plan.cycle.length <= LONGEST_CHAIN);
    assert.deepEqual(plan.whenUp, [2]);
  });

  it("rate a crowd above one foe, and count damage auras while they're on", () => {
    const sets = { name: "", archetype: "brute", powersets: ["super_strength", "fiery_aura"], powers: [], slots: [] };
    const plain = new Hero(ruleset, sets);
    const named = (name: string) =>
      [...plain.primary!._powers, ...plain.secondary!._powers].find((power) => power.display_name === name)!;
    const powers = ["Jab", "Blazing Aura", "Punch", "Haymaker", "Foot Stomp"].map(named);
    const hero = new Hero(ruleset, { ...sets, powers: powers.map(symbolOf) });
    const chains = attackChains(hero, computeTotals(hero, "average"))!;
    assert.ok(chains.area.dps > chains.single.dps * 2);
    assert.deepEqual(
      chains.single.auras.map((aura) => aura.power.display_name),
      ["Blazing Aura"],
    );
    const off = new Hero(ruleset, { ...hero.serialize(), toggled: hero.withToggled(named("Blazing Aura")) });
    const without = attackChains(off, computeTotals(off, "average"))!;
    assert.equal(without.single.auras.length, 0);
    assert.ok(without.single.dps < chains.single.dps);
  });

  it("hit harder while a debuff likely runs, and recharge faster while a recharge proc does", () => {
    const debuff = { source: "Debuff", kinds: ["Smashing"], value: 0.5, seconds: 1000, chance: 1 };
    near(run([attack(100, 1, 0, [debuff])], { cycle: [0], whenUp: [] }, 10, 100).dps, 150, 1);
    const half = { ...debuff, chance: 0.5 };
    // Each start is a fresh chance: after a few, it's almost surely running.
    near(run([attack(100, 1, 0, [half])], { cycle: [0], whenUp: [] }, 10, 100).dps, 150, 1);
    const boost = { source: "Boost", kinds: null, value: 1, seconds: 1000, chance: 1 };
    // Twice as fast: the 2 seconds' recharge takes 1.
    near(run([attack(100, 1, 2, [boost])], { cycle: [0], whenUp: [] }, 10, 100).dps, 50, 1);
  });

  it("count debuff auras that are on, scaled by the purple patch", () => {
    const sets = { name: "", archetype: "brute", powersets: ["battle_axe", "sonic_aura"], powers: [], slots: [] };
    const plain = new Hero(ruleset, sets);
    const named = (name: string) =>
      [...plain.primary!._powers, ...plain.secondary!._powers].find((power) => power.display_name === name)!;
    const powers = ["Beheader", "Sonic Diffusion", "Chop", "Attenuation Blanket", "Gash", "Disruption Aura"].map(named);
    const hero = new Hero(ruleset, { ...sets, powers: powers.map(symbolOf) });
    const totals = computeTotals(hero, "average");
    const on = attackChains(hero, totals)!.single;
    const offHero = new Hero(ruleset, { ...hero.serialize(), toggled: hero.withToggled(named("Disruption Aura")) });
    const off = attackChains(offHero, computeTotals(offHero, "average"))!.single;
    // Brutes' Disruption Aura takes 15% from foes' resistance; against +4 foes, 48% of that.
    near(on.debuff, 0.15 * combatModifier(4), 4);
    near(on.dps / off.dps, (1 - SINGLE_RESISTANCE + on.debuff) / (1 - SINGLE_RESISTANCE), 2);
  });
});
