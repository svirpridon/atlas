import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { enhancementName } from "../avro/index.ts";
import { SPINES_SONIC_FULL, heroFrom, powerNamed, slot, withSlots } from "../test/builds.ts";
import {
  addPiece,
  boostPiece,
  pasteSlots,
  powerSlots,
  removePiece,
  slotEnhancement,
  slottedVersion,
  uniqueElsewhere,
  withPowerSlots,
  withoutSlots,
} from "./slotting.ts";

const hero = heroFrom(SPINES_SONIC_FULL);
const rules = hero.rules;
const all = hero.serialize().slots;
const slotsOf = (name: string) => powerSlots(all, powerNamed(hero, name));
const names = (slots: Array<{ enhancement: number }>) => slots.map((slot) => enhancementName(slot.enhancement));

describe("pasting slots", () => {
  it("copies an archetype set between a melee attack and a point blank area attack", () => {
    const { pasted, left } = pasteSlots(rules, slotsOf("Spine Burst"), powerNamed(hero, "Lunge"));
    assert.equal(pasted.length, 6);
    assert.equal(left.length, 0);
  });

  it("copies nothing from a targeted area set into a melee attack", () => {
    const { pasted, left } = pasteSlots(rules, slotsOf("Throw Spines"), powerNamed(hero, "Lunge"));
    assert.equal(pasted.length, 0);
    assert.equal(left.length, 6);
  });

  it("copies the basic IOs the power takes, and leaves the rest", () => {
    const { pasted, left } = pasteSlots(rules, slotsOf("Melt Armor"), powerNamed(hero, "Hasten"));
    assert.deepEqual(names(pasted), ["crafted_recharge", "crafted_recharge"]);
    assert.deepEqual(names(left), ["crafted_accuracy"]);
  });
});

describe("one power's slots in the build", () => {
  it("keeps the other slots where they were and puts new ones at the end", () => {
    const hasten = powerNamed(hero, "Hasten");
    const recharge = rules.boosts.get("crafted_recharge")!;
    const next = addPiece(rules, hasten, powerSlots(all, hasten), recharge);
    const updated = withPowerSlots(all, hasten, next);
    assert.equal(updated.length, all.length + 1);
    assert.deepEqual(updated.slice(0, all.length), all);
    assert.equal(slotEnhancement(rules, updated.at(-1)!), recharge);
  });

  it("emptying a power drops only its slots", () => {
    const lunge = powerNamed(hero, "Lunge");
    const updated = withPowerSlots(all, lunge, []);
    assert.equal(updated.length, all.length - 6);
    assert.equal(powerSlots(updated, lunge).length, 0);
  });
});

describe("changing a power's slots", () => {
  const lunge = powerNamed(hero, "Lunge");
  const hasten = powerNamed(hero, "Hasten");
  const recharge = rules.boosts.get("crafted_recharge")!;

  it("strict adds skip what the power doesn't take, set pieces it has, and full powers", () => {
    const ragnarok = rules.boosts.get("crafted_ragnarok_a")!;
    assert.equal(addPiece(rules, lunge, [], ragnarok, true).length, 0);
    const piece = slotEnhancement(rules, slotsOf("Lunge")[0])!;
    assert.equal(addPiece(rules, lunge, slotsOf("Lunge").slice(0, 3), piece, true).length, 3);
    assert.equal(addPiece(rules, lunge, slotsOf("Lunge"), recharge).length, 6);
  });

  it("boosts one piece at a time and removes the one asked for", () => {
    const boosted = boostPiece(slotsOf("Hasten"), recharge, true);
    assert.deepEqual(
      boosted.map((slot) => slot.boosted),
      [true, false],
    );
    assert.deepEqual(
      removePiece(boosted, recharge, false).map((slot) => slot.boosted),
      [true],
    );
    assert.equal(removePiece(slotsOf("Hasten"), rules.boosts.get("crafted_accuracy")!).length, 2);
    assert.equal(powerSlots(withPowerSlots(all, hasten, boosted), hasten)[0].boosted, true);
  });

  it("cutting takes out each cut piece once", () => {
    const taken = slotsOf("Melt Armor").slice(1);
    assert.deepEqual(names(withoutSlots(slotsOf("Melt Armor"), taken)), ["crafted_accuracy"]);
  });
});

describe("unique pieces in use elsewhere", () => {
  const piece = (name: string) => rules.boosts.get(name)!;

  it("name the power a unique is already slotted in", () => {
    const found = uniqueElsewhere(hero, powerNamed(hero, "Stamina"), piece("crafted_miracle_f"));
    assert.equal(found?.power, powerNamed(hero, "Health"));
    assert.equal(found?.piece, piece("crafted_miracle_f"));
  });

  it("leave a unique free in the power that has it, and pieces that aren't unique", () => {
    assert.equal(uniqueElsewhere(hero, powerNamed(hero, "Health"), piece("crafted_miracle_f")), null);
    assert.equal(uniqueElsewhere(hero, powerNamed(hero, "Stamina"), piece("crafted_miracle_a")), null);
  });
});

describe("the version of a piece slotted", () => {
  const lunge = powerNamed(hero, "Lunge");
  const piece = (name: string) => rules.boosts.get(name)!;
  const slotting = (...names: Array<string>) =>
    withSlots(hero, [
      ...all.filter((each) => each.power !== slot(lunge, "").power),
      ...names.map((name) => slot(lunge, name)),
    ]).slotsFor(lunge);

  it("is the attuned piece when that's what's slotted", () => {
    const slots = slotting("attuned_touch_of_death_a", "crafted_touch_of_death_b");
    assert.equal(slottedVersion(slots, piece("crafted_touch_of_death_a"))?.name, "attuned_touch_of_death_a");
    assert.equal(slottedVersion(slots, piece("crafted_touch_of_death_b"))?.name, "crafted_touch_of_death_b");
  });

  it("is nothing when neither version is slotted", () => {
    assert.equal(slottedVersion(slotting("crafted_touch_of_death_a"), piece("crafted_touch_of_death_c")), undefined);
  });
});
