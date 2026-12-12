import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { SPINES_SONIC, heroFrom, powerNamed, slot, withSlots } from "../test/builds.ts";
import type { Hero } from "./index.ts";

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
  it("makes the sixth copy of a bonus an error", () => {
    const hero = withSlots(
      base,
      attacks.map((power) => slot(power, "attuned_luck_of_the_gambler_f")),
    );
    const capped = problems(hero).filter(([, , problem]) => problem.startsWith("Rule of five"));
    assert.equal(capped.length, 1);
    assert.equal(capped[0][0], "Sonic Boom");
    assert.equal(problems(hero, "slotWarnings").length, 0);
  });

  it("only warns about a capped bonus under bigger ones that still count", () => {
    // Two Hecatomb pieces in five powers use up the 2-piece bonus; a sixth power's full set
    // still gets its 3- to 6-piece bonuses.
    const pieces = ["a", "b", "c", "d", "e", "f"].map((letter) => `crafted_hecatomb_${letter}`);
    const hero = withSlots(base, [
      ...attacks.slice(0, 5).flatMap((power) => pieces.slice(0, 2).map((piece) => slot(power, piece))),
      ...pieces.map((piece) => slot(attacks[5], piece)),
    ]);
    assert.deepEqual(
      problems(hero).filter(([, , problem]) => problem.startsWith("Rule of five")),
      [],
    );
    const warnings = problems(hero, "slotWarnings");
    assert.equal(warnings.length, 1);
    assert.equal(warnings[0][0], "Sonic Boom");
    assert.match(warnings[0][2], /2-piece Hecatomb bonus/);
  });
});
