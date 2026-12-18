import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { ruleset } from "../data/index.ts";
import type { Power } from "./powers.ts";
import { SlotContext, checkSlotRequires, isAvailableFor } from "./requires.ts";

// Whether a power with this requirement can be taken by a character with these powers.
const allows = (requires: string, owned: Array<string>) => isAvailableFor("brute", owned, [])({ requires } as Power);

describe("power requirements", () => {
  it("bind && tighter than ||", () => {
    assert.equal(allows("Pool.A.X || Pool.A.Y && Pool.A.Z", ["Pool.A.X"]), true);
    assert.equal(allows("Pool.A.Y && Pool.A.Z || Pool.A.X", ["Pool.A.X"]), true);
    assert.equal(allows("Pool.A.X || Pool.A.Y && Pool.A.Z", ["Pool.A.Y"]), false);
  });

  it("add before comparing", () => {
    assert.equal(allows("Pool.A.X + Pool.A.Y > 1", ["Pool.A.X"]), false);
    assert.equal(allows("Pool.A.X + Pool.A.Y > 1", ["Pool.A.X", "Pool.A.Y"]), true);
  });

  it("negate only what follows", () => {
    assert.equal(allows("!Pool.A.X && Pool.A.Y", ["Pool.A.Y"]), true);
    assert.equal(allows("!(Pool.A.X || Pool.A.Y)", ["Pool.A.Y"]), false);
  });

  it("match names ignoring case", () => {
    assert.equal(allows("Pool.Fighting.Boxing", ["pool.fighting.boxing"]), true);
  });

  it("check the archetype", () => {
    assert.equal(allows("$archetype == @Class_Brute", []), true);
    assert.equal(allows("($archetype == @Class_Tanker) || ($archetype == @Class_Brute)", []), true);
    assert.equal(allows("$archetype == @Class_Tanker", []), false);
  });

  it("can't be met when they can't be read", () => {
    assert.equal(allows("Pool.A.X &&", ["Pool.A.X"]), false);
  });
});

const requirement = (name: string) => ruleset.boosts.get(name)!.slot_requires;
const brute = (slotted: Array<string> = [], level = 50): SlotContext => ({
  archetype: "brute",
  level,
  slotted: (name) => slotted.filter((each) => each === name).length,
});

describe("slot requirements", () => {
  const superior = requirement("superior_attuned_superior_brutes_fury_a");

  it("pass when met", () => {
    assert.deepEqual(checkSlotRequires(superior, brute()), []);
  });

  it("name a unique piece already slotted", () => {
    assert.deepEqual(checkSlotRequires(superior, brute(["attuned_brutes_fury_a"])), [
      { kind: "unique", pieces: ["attuned_brutes_fury_a"] },
    ]);
  });

  it("keep archetype pieces to their archetype", () => {
    assert.deepEqual(checkSlotRequires(superior, { ...brute(), archetype: "blaster" }), [
      { kind: "archetype", archetypes: ["brute"] },
    ]);
  });

  it("keep superior pieces to level 50", () => {
    assert.deepEqual(checkSlotRequires(superior, brute([], 49)), [{ kind: "level", level: 50 }]);
  });

  it("leave pieces that aren't unique alone", () => {
    assert.equal(requirement("attuned_luck_of_the_gambler_f"), "");
  });
});
