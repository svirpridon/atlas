import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { ruleset } from "../data/index.ts";
import { SPINES_SONIC, heroFrom, powerNamed, slot, withSlots } from "../test/builds.ts";
import { Hero } from "./index.ts";

// Archetype and winter sets: a level 50 build always has the superior pieces, a lower one
// the standard pieces, whichever the link stored.
const level50 = heroFrom(SPINES_SONIC);
const lunge = powerNamed(level50, "Lunge");
// The same build with its level 49 pick left empty, so a level 48 character.
const below50 = (hero: Hero) =>
  new Hero(ruleset, { ...hero.serialize(), powers: hero.serialize().powers.slice(0, -1) });
const pieces = (hero: Hero) => hero.slotsFor(lunge).map((each) => each.enhancement!.name);

describe("superior archetype and winter pieces", () => {
  it("slots superior pieces at 50", () => {
    assert.equal(level50.level, 50);
    const hero = withSlots(level50, [slot(lunge, "attuned_brutes_fury_a"), slot(lunge, "attuned_avalanche_a")]);
    assert.deepEqual(pieces(hero).sort(), ["superior_attuned_avalanche_a", "superior_attuned_superior_brutes_fury_a"]);
  });

  it("slots standard pieces below 50", () => {
    const hero = below50(level50);
    assert.ok(hero.level < 50);
    assert.ok(pieces(hero).every((name) => name.startsWith("attuned_brutes_fury_")));
    assert.deepEqual(hero.validation.slots.size, 0);
  });

  it("turns standard pieces superior when the level 49 pick is filled", () => {
    const low = below50(level50);
    const filled = new Hero(ruleset, { ...low.serialize(), powers: level50.serialize().powers });
    assert.equal(filled.level, 50);
    assert.deepEqual(pieces(filled), pieces(level50));
  });

  it("shows one version of each set in the picker", () => {
    const sets = ruleset.boostSets.filter((set) => /Brute's Fury$/.test(set.display_name));
    assert.deepEqual(
      sets.filter((set) => ruleset.setAt(set, 50) === set).map((set) => set.display_name),
      ["Superior Brute's Fury"],
    );
    assert.deepEqual(
      sets.filter((set) => ruleset.setAt(set, 30) === set).map((set) => set.display_name),
      ["Brute's Fury"],
    );
  });
});
