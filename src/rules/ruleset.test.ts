import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { ruleset } from "../data/index.ts";
import { diversify, hasFlag } from "./enhancements.ts";
import { SUPERIOR_LEVEL } from "./ruleset.ts";

// The game's rules as the data has them: levels, enhancements and their sets.

const near = (actual: number, expected: number, digits = 4) =>
  assert.ok(Math.abs(actual - expected) < 0.5 * 10 ** -digits, `${actual} isn't ${expected}`);
const boost = (name: string) => ruleset.boosts.get(name)!;
const set = (name: string) => ruleset.boostSets.find((each) => each.display_name === name)!;

describe("flags", () => {
  it("test flags past 32 bits, where bitwise & would wrap", () => {
    const high = 2 ** 33;
    assert.equal(hasFlag(high + 4 + 1, high), true);
    assert.equal(hasFlag(high + 4 + 1, 4), true);
    assert.equal(hasFlag(high + 4 + 1, 2), false);
    assert.equal(hasFlag(4 + 1, high), false);
  });
});

describe("enhancement diversification", () => {
  const tiers = ruleset.diversification.default;

  it("leaves slotting up to 70% alone", () => {
    for (const total of [0, 0.25, 0.5, 0.7]) {
      near(diversify(total, tiers), total);
    }
  });

  it("follows the game's schedule past it", () => {
    // 90% of what's between 70% and 90%, 70% of what's up to 100%, then 15%.
    near(diversify(0.9, tiers), 0.88);
    near(diversify(1.0, tiers), 0.95);
    near(diversify(1.2, tiers), 0.98);
  });

  it("never takes away or gives more than is slotted", () => {
    for (const each of Object.values(ruleset.diversification)) {
      let previous = 0;
      for (let total = 0; total <= 4; total += 0.05) {
        const result = diversify(total, each);
        assert.ok(result >= previous - 1e-12, `diversification drops at ${total}`);
        assert.ok(result <= total + 1e-12, `diversification adds at ${total}`);
        previous = result;
      }
    }
  });
});

describe("enhancement strength", () => {
  const damage = boost("crafted_damage");

  it("a level 50 Damage IO is 42.4%, boosted to 50+5 44.3%", () => {
    near(damage.strengths(ruleset.strengthTables, 50).Damage, 0.4238);
    near(damage.strengths(ruleset.strengthTables, 55).Damage, 0.4427);
  });

  it("grows with level, and stays within the table", () => {
    const at = (level: number) => damage.strengths(ruleset.strengthTables, level).Damage;
    for (let level = 2; level <= 55; level++) {
      assert.ok(at(level) >= at(level - 1), `weaker at ${level}`);
    }
    const top = ruleset.strengthTables.Melee_Boosts_33.length;
    assert.equal(at(0), at(1));
    assert.equal(at(1000), at(top));
  });

  it("gives each aspect of a multi-aspect piece", () => {
    const strengths = boost("superior_attuned_superior_brutes_fury_a").strengths(ruleset.strengthTables, 50);
    assert.deepEqual(Object.keys(strengths).sort(), ["Accuracy", "Damage"]);
    assert.equal(strengths.Accuracy, strengths.Damage);
    // A superior ATO piece is stronger than the standard one.
    const standard = boost("attuned_brutes_fury_a").strengths(ruleset.strengthTables, 50);
    assert.ok(strengths.Damage > standard.Damage);
  });

  it("gives procs no enhancement", () => {
    assert.deepEqual(boost("crafted_hecatomb_f").strengths(ruleset.strengthTables, 50), {});
  });
});

describe("enhancement names", () => {
  it("shorten basic IOs", () => {
    assert.equal(boost("crafted_damage").shortName, "Damage");
    assert.equal(boost("crafted_damage").isBasicIO, true);
    assert.equal(boost("crafted_hecatomb_a").isBasicIO, false);
  });

  it("name a set piece without its set or archetype", () => {
    assert.equal(boost("crafted_luck_of_the_gambler_f").pieceName, "Defense/Increased Global Recharge Speed");
    assert.equal(boost("superior_attuned_superior_brutes_fury_a").pieceName, "Accuracy/Damage");
    assert.equal(boost("attuned_assassins_mark_a").display_name, "Assassin's Mark: Accuracy/Damage (Stalker)");
    assert.equal(boost("attuned_assassins_mark_a").pieceName, "Accuracy/Damage");
  });
});

describe("enhancement sets", () => {
  it("total a stat over every bonus", () => {
    // Luck of the Gambler's only recharge is its unique piece's 7.5%.
    near(set("Luck of the Gambler").bonusTotal("Recharge"), 0.075);
    near(set("Hecatomb").bonusTotal("Recharge"), 0.1);
    near(set("Hecatomb").bonusTotal("Resistance (Fire)"), 0.06);
    assert.equal(set("Hecatomb").bonusTotal("Defense (Melee)"), 0);
  });

  it("scale archetype sets to the character, and give other sets a range", () => {
    assert.equal(set("Brute's Fury").scales, true);
    assert.equal(set("Superior Brute's Fury").scales, true);
    assert.equal(set("Hecatomb").scales, false);
    assert.deepEqual([set("Luck of the Gambler").min_level, set("Luck of the Gambler").max_level], [25, 50]);
  });

  it("name their category readably", () => {
    assert.equal(set("Hecatomb").categoryName, "Melee Damage");
    assert.equal(set("Brute's Fury").categoryName, "Brute Archetype Sets");
    const names = new Set(ruleset.boostSets.map((each) => each.categoryName));
    assert.ok(names.has("Leaping & Sprints"));
    assert.ok([...names].every((name) => name && !name.includes("_")));
  });
});

describe("the game's levels", () => {
  it("power picks", () => {
    assert.deepEqual(
      ruleset.power_levels,
      [1, 1, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30, 32, 35, 38, 41, 44, 47, 49],
    );
  });

  it("added slots, pools and epics", () => {
    assert.equal(ruleset.slot_levels.length, 67);
    assert.equal(ruleset.slot_levels[0], 3);
    assert.equal(ruleset.slot_levels.at(-1), 50);
    assert.deepEqual(
      ruleset.slot_levels,
      [...ruleset.slot_levels].sort((a, b) => a - b),
    );
    assert.deepEqual(ruleset.pool_levels, [4, 6, 8, 10]);
    assert.equal(ruleset.epic_level, 35);
  });
});

describe("sets and their pieces", () => {
  it("know every piece's set, crafted or attuned", () => {
    const hecatomb = set("Hecatomb");
    assert.equal(ruleset.setOf.get("crafted_hecatomb_a"), hecatomb);
    assert.equal(ruleset.setOf.get("attuned_hecatomb_a"), hecatomb);
    assert.equal(ruleset.setOf.get("crafted_damage"), undefined);
  });

  it("have data for every piece", () => {
    for (const each of ruleset.boostSets) {
      for (const name of each.pieceNames) {
        assert.ok(ruleset.boosts.has(name), `${each.display_name} has no ${name}`);
      }
    }
  });

  it("pair standard and superior versions piece for piece", () => {
    const byName = new Map(ruleset.boostSets.map((each) => [each.display_name, each]));
    const pairs = ruleset.boostSets.filter(
      (each) => each.display_name.startsWith("Superior ") && byName.has(each.display_name.slice("Superior ".length)),
    );
    assert.ok(pairs.length > 0);
    for (const superior of pairs) {
      const standard = byName.get(superior.display_name.slice("Superior ".length))!;
      assert.equal(superior.pieceNames.length, standard.pieceNames.length, superior.display_name);
    }
  });
});

describe("superior versions", () => {
  const standard = "attuned_brutes_fury_a";
  const superior = "superior_attuned_superior_brutes_fury_a";

  it("slot the superior piece at 50 and the standard one below, whichever is asked for", () => {
    for (const name of [standard, superior]) {
      assert.equal(ruleset.pieceAt(name, SUPERIOR_LEVEL), superior);
      assert.equal(ruleset.pieceAt(name, SUPERIOR_LEVEL - 1), standard);
    }
    assert.equal(ruleset.setAt(set("Brute's Fury"), 50), set("Superior Brute's Fury"));
    assert.equal(ruleset.setAt(set("Superior Brute's Fury"), 20), set("Brute's Fury"));
  });

  it("leave pieces and sets without a superior version alone", () => {
    for (const level of [1, 30, 50]) {
      assert.equal(ruleset.pieceAt("crafted_hecatomb_a", level), "crafted_hecatomb_a");
      assert.equal(ruleset.pieceAt("crafted_damage", level), "crafted_damage");
      assert.equal(ruleset.setAt(set("Hecatomb"), level), set("Hecatomb"));
    }
  });

  it("settle on one version for a level", () => {
    for (const name of ruleset.boosts.keys()) {
      for (const level of [49, 50]) {
        const piece = ruleset.pieceAt(name, level);
        assert.ok(ruleset.boosts.has(piece), `${name} at ${level} is ${piece}, which isn't a piece`);
        assert.equal(ruleset.pieceAt(piece, level), piece);
      }
    }
  });
});
