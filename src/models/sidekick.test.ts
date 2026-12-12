import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { ruleset } from "../data/index.ts";
import { SPINES_SONIC, heroFrom, powerNamed } from "../test/builds.ts";
import { Hero } from "./index.ts";
import { powerStats } from "./stats.ts";
import { computeTotals } from "./totals.ts";

// Numbers checked against CoH Sidekick with the same build (Sidekick 1.2.5, December 2026),
// with Sidekick's Spine Burst switched to Superior Unrelenting Fury, as this builder slots at 50.
const hero = heroFrom(SPINES_SONIC);
const near = (actual: number, expected: number, digits = 2) =>
  assert.ok(Math.abs(actual - expected) < 0.5 * 10 ** -digits, `${actual} isn't ${expected}`);

describe("totals match CoH Sidekick", () => {
  // Sidekick had Quills, Equalization and Hasten off and no Fury.
  const quills = powerNamed(hero, "Quills");
  const sidekick = new Hero(ruleset, { ...hero.serialize(), toggled: hero.withToggled(quills) });
  const totals = computeTotals(sidekick, "perma", 0);
  const hasten = totals.sources.get("Recharge")!.find((source) => source.label === "Hasten")!.value;

  it("resistance", () => {
    for (const [type, value] of Object.entries({
      Smashing: 79.34,
      Lethal: 79.34,
      Fire: 73.34,
      Cold: 73.34,
      Energy: 73.34,
      Negative: 73.34,
      Toxic: 67.34,
      Psionic: 53.87,
    })) {
      near(totals.resistance[type] * 100, value);
    }
  });

  it("defense", () => {
    for (const [type, value] of Object.entries({
      Melee: 11.75,
      Ranged: 4.25,
      AoE: 4.25,
      Smashing: 11.75,
      Fire: 4.25,
    })) {
      near(totals.defense[type] * 100, value);
    }
  });

  it("damage, recharge, hit points", () => {
    near(totals.damage * 100, 8);
    near((totals.recharge - hasten) * 100, 30);
    near(totals.maxHP, 1654.5, 1);
  });

  it("without the slotting Sidekick's Health and Stamina lacked", () => {
    // Sidekick: Stamina +25%, Ultrasonic Flow +21.36%, set bonus; Health +40%, set bonus.
    const recovery = totals.sources.get("Recovery")!;
    near(recovery.find((source) => source.label === "Ultrasonic Flow")!.value * 100, 21.36);
    near(totals.sources.get("Regeneration")!.find((source) => source.label === "Health")!.value * 100, 40);
  });
});

describe("power numbers match CoH Sidekick", () => {
  it("Lunge's damage, including its chance-per-tick toxic damage", () => {
    const lunge = powerNamed(hero, "Lunge");
    const stats = powerStats(ruleset, hero.archetype!, lunge, hero.slotsFor(lunge));
    const stat = (label: string) => stats.find((each) => each.label === label)!;
    near(stat("Lethal damage").base, 45.05);
    near(stat("Lethal damage").enhanced, 90.7);
    near(stat("Toxic damage").base, 13.18);
    near(stat("Toxic damage").enhanced, 26.55);
    near(stat("Total damage").enhanced, 117.25);
  });

  it("what a power gives the character, base and slotted", () => {
    // Sidekick: Ultrasonic Flow +21.36% recovery with an Endurance Modification IO.
    const flow = powerNamed(hero, "Ultrasonic Flow");
    const recovery = powerStats(ruleset, hero.archetype!, flow, hero.slotsFor(flow)).find(
      (each) => each.label === "Recovery",
    )!;
    near(recovery.base * 100, 15);
    near(recovery.enhanced * 100, 21.36);
    // Sonic Diffusion: 47.14% to Smashing, Lethal and Toxic, in one row.
    const diffusion = powerNamed(hero, "Sonic Diffusion");
    const resistance = powerStats(ruleset, hero.archetype!, diffusion, hero.slotsFor(diffusion)).find((each) =>
      each.label.startsWith("Resistance"),
    )!;
    assert.equal(resistance.label, "Resistance (S/L/T)");
    near(resistance.enhanced * 100, 47.14);
  });

  it("adds global damage to the slotting rather than multiplying it", () => {
    // Sidekick at 0 Fury with +6% from sets: 45.05 × (1 + 1.0136 + 0.06) = 93.4.
    const lunge = powerNamed(hero, "Lunge");
    const global = { damage: 0.06, accuracy: 0, recharge: 0, enduranceDiscount: 0 };
    const lethal = powerStats(ruleset, hero.archetype!, lunge, hero.slotsFor(lunge), global).find(
      (each) => each.label === "Lethal damage",
    )!;
    near(lethal.total!, 93.4, 1);
  });
});
