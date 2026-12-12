import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { ruleset } from "../data/index.ts";
import { SlotContext, checkSlotRequires } from "./requires.ts";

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
