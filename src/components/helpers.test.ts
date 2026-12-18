import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { ruleset } from "../data/index.ts";
import { PrimaryPowerSet } from "../rules";
import { iconicPowers } from "../rules/iconic.ts";
import { SPINES_SONIC, heroFrom, powerNamed, slot, withSlots } from "../test/builds.ts";
import { dataDate, pieceLabel } from "./labels.ts";
import { iconicPower } from "./powersets.tsx";
import { slotProblems, withProblems } from "./problems.ts";

// The components' helpers that don't draw anything.

describe("piece labels", () => {
  it("abbreviate each aspect", () => {
    assert.equal(pieceLabel("Accuracy/Damage/Endurance"), "acc/dam/end");
    assert.equal(pieceLabel("Damage/Endurance/Recharge"), "dam/end/rech");
    assert.equal(pieceLabel("Defense/Increased Global Recharge Speed"), "def/+rech");
  });

  it("mark procs with %", () => {
    assert.equal(pieceLabel("Chance for Smashing Damage"), "%smash dam");
    assert.equal(pieceLabel("Chance for Negative Energy Damage"), "%neg dam");
    assert.equal(pieceLabel("Recharge/Chance for Knockdown"), "rech/%kd");
    assert.equal(pieceLabel("Chance to Heal Self"), "%heal self");
  });

  it("keep one aspect named with a slash together", () => {
    assert.equal(pieceLabel("Taunt/Placate/Recharge"), "taunt/rech");
    assert.equal(pieceLabel("Healing/Absorb/Endurance"), "heal/end");
    assert.equal(pieceLabel("Recharge/Chance for +Regen/+Recovery"), "rech/%+regen/+recov");
    assert.equal(pieceLabel("Recharge/Chance for +Damage"), "rech/%+dam");
    assert.equal(pieceLabel("Knockback to Knockdown"), "kb→kd");
  });

  it("label every set piece, briefly and in lower case", () => {
    for (const set of ruleset.boostSets) {
      for (const name of set.pieceNames) {
        const piece = ruleset.boosts.get(name)!.pieceName;
        const label = pieceLabel(piece);
        assert.ok(label.length > 0, `${piece} has no label`);
        assert.ok(label.length <= piece.length, `${piece}'s label "${label}" is longer`);
        assert.equal(label, label.toLowerCase(), `${piece}'s label "${label}" isn't lower case`);
      }
    }
  });
});

const everySet = ruleset._archetypes.flatMap((archetype) => archetype.sets);

describe("iconic powers", () => {
  it("name powersets the game has", () => {
    const names = new Set(everySet.map((set) => set.display_name));
    assert.deepEqual(
      Object.keys(iconicPowers).filter((name) => !names.has(name)),
      [],
    );
  });

  it("find one of their powers in every version of a set", () => {
    const missing = everySet
      .filter((set) => !iconicPowers[set.display_name]?.includes(iconicPower(set)!.display_name))
      .map((set) => `${set.full_name} (${set.display_name})`);
    assert.deepEqual(missing, []);
  });

  it("stand for the set rather than its first power", () => {
    const speed = everySet.find((set) => set.display_name === "Speed")!;
    const leaping = everySet.find((set) => set.display_name === "Leaping")!;
    assert.equal(iconicPower(speed)!.display_name, "Super Speed");
    assert.equal(iconicPower(leaping)!.display_name, "Super Jump");
  });

  it("fall back to a set's first power", () => {
    const powers = everySet.find((set) => set.display_name === "Spines")!._powers;
    const unlisted = new PrimaryPowerSet("unlisted", "Test.unlisted", "Not A Real Set", powers);
    assert.equal(iconicPower(unlisted), powers[0]);
    assert.equal(iconicPower(new PrimaryPowerSet("empty", "Test.empty", "Spines", [])), undefined);
  });
});

const base = heroFrom(SPINES_SONIC);
const lunge = powerNamed(base, "Lunge");
const burst = powerNamed(base, "Spine Burst");

describe("problem tooltips", () => {
  it("list each problem on a line of its own", () => {
    assert.equal(withProblems("Lunge"), "Lunge");
    assert.equal(withProblems("Lunge", ["one", "two"]), "Lunge\n⚠ one\n⚠ two");
  });

  it("mark a slot the game wouldn't allow as invalid", () => {
    const hero = withSlots(base, [
      slot(lunge, "superior_attuned_superior_brutes_fury_a"),
      slot(burst, "superior_attuned_superior_brutes_fury_a"),
    ]);
    const [fine] = hero.slotsFor(lunge);
    const [twice] = hero.slotsFor(burst);
    assert.deepEqual(slotProblems(hero, fine, "piece"), { status: "", title: "piece" });
    const { status, title } = slotProblems(hero, twice, "piece");
    assert.equal(status, "invalid");
    assert.match(title, /^piece\n⚠ .*is unique/);
  });

  it("list warnings too, but mark the slot invalid when it has errors", () => {
    // Two Hecatomb pieces in five attacks, and a full set in a sixth: its 2-piece bonus is
    // capped (a warning), and Hecatomb pieces are unique (errors).
    const attacks = ["Lunge", "Spine Burst", "Impale", "Ripper", "Throw Spines", "Sonic Boom"].map((name) =>
      powerNamed(base, name),
    );
    const pieces = ["a", "b", "c", "d", "e", "f"].map((letter) => `crafted_hecatomb_${letter}`);
    const hero = withSlots(base, [
      ...attacks.slice(0, 5).flatMap((power) => pieces.slice(0, 2).map((piece) => slot(power, piece))),
      ...pieces.map((piece) => slot(attacks[5], piece)),
    ]);
    const capped = hero.slotsFor(attacks[5]).find((each) => hero.validation.slotWarnings.has(each))!;
    assert.ok(hero.validation.slots.has(capped));
    const { status, title } = slotProblems(hero, capped, "piece");
    assert.equal(status, "invalid");
    const lines = title.split("\n");
    assert.match(lines.at(-1)!, /^⚠ Rule of five/);
    assert.equal(lines.length, 1 + hero.validation.slots.get(capped)!.length + 1);
  });
});

describe("the game data's date", () => {
  it("reads the export's date from the revision", () => {
    assert.equal(dataDate("homecoming-20261207"), "December 7, 2026");
  });

  it("leaves a revision without a date as it is", () => {
    assert.equal(dataDate("homecoming"), "homecoming");
  });
});
