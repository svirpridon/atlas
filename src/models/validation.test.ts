import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { SPINES_SONIC, heroFrom, powerNamed, slot, withSlots } from "../test/builds.ts";
import { ruleset } from "../data/index.ts";
import { Hero } from "./index.ts";

const base = heroFrom(SPINES_SONIC);
const attacks = ["Lunge", "Spine Burst", "Impale", "Ripper", "Throw Spines", "Sonic Boom"].map((name) =>
  powerNamed(base, name),
);

// Every problem the validation found, as [power, piece, problem].
const problems = (hero: Hero, which: "slots" | "slotWarnings" = "slots") =>
  [...hero.validation[which]].flatMap(([s, list]) =>
    list.map((problem) => [s.power.display_name, s.enhancement?.name, problem] as const),
  );

describe("unique pieces", () => {
  it("flags an archetype set's piece slotted in two powers", () => {
    const hero = withSlots(base, [
      slot(attacks[0], "superior_attuned_superior_brutes_fury_a"),
      slot(attacks[1], "superior_attuned_superior_brutes_fury_a"),
    ]);
    const unique = problems(hero).filter(([, , problem]) => problem.includes("is unique"));
    assert.equal(unique.length, 1);
    assert.equal(unique[0][0], "Spine Burst");
  });

  it("lets Luck of the Gambler's +Recharge go in several powers", () => {
    const hero = withSlots(base, [
      slot(attacks[0], "attuned_luck_of_the_gambler_f"),
      slot(attacks[1], "attuned_luck_of_the_gambler_f"),
    ]);
    assert.deepEqual(
      problems(hero).filter(([, , problem]) => problem.includes("is unique")),
      [],
    );
  });

  it("keeps archetype sets to their archetype", () => {
    const hero = withSlots(base, [slot(attacks[0], "superior_attuned_superior_blasters_wrath_a")]);
    assert.ok(problems(hero).some(([, , problem]) => problem.startsWith("Only Blasters can slot")));
  });
});

describe("rule of five", () => {
  // The rule counts a bonus however it's earned, whichever set gives it: these four sets'
  // 2-piece bonuses are all the same 3% Lethal/Smashing/Mez resistance. Two pieces in each
  // of five powers (in build order, and every one legal) use it up.
  const pieces = (set: string, count: number) =>
    ["a", "b", "c", "d", "e", "f"].slice(0, count).map((letter) => `crafted_${set}_${letter}`);
  const fiveCopies = (
    [
      ["Lunge", "crushing_impact"],
      ["Spine Burst", "multi_strike"],
      ["Equalization", "doctored_wounds"],
      ["Quills", "multi_strike"],
      ["Ripper", "multi_strike"],
    ] as const
  ).flatMap(([power, set]) => pieces(set, 2).map((piece) => slot(powerNamed(base, power), piece)));
  const throwSpines = powerNamed(base, "Throw Spines");

  it("makes a sixth copy from another set an error", () => {
    const hero = withSlots(base, [...fiveCopies, ...pieces("detonation", 2).map((piece) => slot(throwSpines, piece))]);
    const all = problems(hero);
    assert.equal(all.length, 1, "only the sixth copy is a problem");
    assert.equal(all[0][0], "Throw Spines");
    assert.match(all[0][2], /^Rule of five/);
    assert.deepEqual(problems(hero, "slotWarnings"), []);
  });

  it("only warns about a capped bonus under bigger ones that still count", () => {
    // A full Detonation set's 2-piece bonus is the sixth copy, but its 3- to 6-piece
    // bonuses still count.
    const hero = withSlots(base, [...fiveCopies, ...pieces("detonation", 6).map((piece) => slot(throwSpines, piece))]);
    assert.deepEqual(problems(hero), [], "the build is legal");
    const warnings = problems(hero, "slotWarnings");
    assert.equal(warnings.length, 1);
    assert.equal(warnings[0][0], "Throw Spines");
    assert.match(warnings[0][2], /2-piece Detonation bonus/);
  });
});

describe("added slots", () => {
  it("count the slots placed past each power's own, out of those granted", () => {
    // Lunge with three slots uses two added ones.
    const hero = withSlots(base, [
      slot(attacks[0], "crafted_damage"),
      slot(attacks[0], "crafted_damage"),
      slot(attacks[0], "crafted_damage"),
    ]);
    assert.deepEqual(hero.validation.addedSlots, { used: 2, granted: hero.rules.slot_levels.length });
  });
});

describe("open sockets", () => {
  it("share the unplaced added slots out evenly, and go as slots are placed", () => {
    const empty = new Hero(ruleset, { ...heroFrom(SPINES_SONIC).serialize(), slots: [] });
    const { granted } = empty.validation.addedSlots;
    const counts = [...empty.openSockets.values()];
    // Each power's own slot, plus every added slot.
    assert.equal(
      counts.reduce((a, b) => a + b, 0),
      empty.powers.length + empty.inherents.length + granted,
    );
    assert.ok(Math.max(...counts) - Math.min(...counts) <= 1);

    const full = heroFrom(SPINES_SONIC);
    if (full.validation.addedSlots.used >= full.validation.addedSlots.granted) {
      for (const [power, open] of full.openSockets) {
        assert.equal(open, full.slotsFor(power).length === 0 ? 1 : 0, power.display_name);
      }
    }
  });
});

describe("powersets that can't go together", () => {
  const problems = (archetype: string, powersets: Array<string>) =>
    [
      ...new Hero(ruleset, { name: "", archetype, powersets, powers: [], slots: [] }).validation.powersets.values(),
    ].flat();

  it("flag Shield Defense with a weapon set", () => {
    assert.ok(problems("scrapper", ["katana", "shield_defense"]).length > 0);
  });

  it("leave alone a level 1 power that needs powers of its own set", () => {
    // Wind Control's Clear Skies needs its Vortex and Vacuum.
    assert.deepEqual(problems("controller", ["wind_control", "empathy"]), []);
  });

  it("leave alone a level 1 power one of its own set's powers excludes", () => {
    // An Ice Armor power can't be had with its Hoarfrost.
    assert.deepEqual(problems("brute", ["super_strength", "ice_armor"]), []);
  });
});
