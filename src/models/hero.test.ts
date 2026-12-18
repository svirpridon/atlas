import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { EMPTY_PICK } from "../avro/power.ts";
import { ruleset } from "../data/index.ts";
import { PowerType } from "../rules";
import { SPINES_SONIC, heroFrom, powerNamed, slot, withSlots } from "../test/builds.ts";
import { Hero, maxBoost } from "./index.ts";

const hero = heroFrom(SPINES_SONIC);
// The same build with only its first `count` picks.
const firstPicks = (count: number) =>
  new Hero(ruleset, { ...hero.serialize(), powers: hero.serialize().powers.slice(0, count) });
const nobody = new Hero(ruleset, { name: "", archetype: null, powersets: [], powers: [], slots: [] });

describe("a character", () => {
  it("is described by name, sets and archetype", () => {
    assert.equal(hero.description, "He Needs A Name (Spines/Sonic Aura Brute)");
    assert.equal(nobody.description, "Anonymous");
  });

  it("is the level before its first empty pick", () => {
    assert.equal(hero.level, 50);
    // Picks through level 32 filled, the level 35 pick empty.
    assert.equal(firstPicks(18).level, 34);
    assert.equal(firstPicks(23).level, 48);
    assert.equal(nobody.level, 1);
  });

  it("without an archetype has nothing", () => {
    assert.equal(nobody.picks.length, ruleset.power_levels.length);
    assert.ok(nobody.picks.every((pick) => pick === null));
    assert.deepEqual(nobody.availablePowerSets, []);
    assert.deepEqual(nobody.choicesFor(0), []);
  });

  it("keeps only the first pick of a power a link picks twice", () => {
    const powers = hero.serialize().powers;
    const twice = new Hero(ruleset, { ...hero.serialize(), powers: powers.with(5, powers[2]) });
    assert.equal(twice.picks[2], hero.picks[2]);
    assert.equal(twice.picks[5], null);
    assert.equal(twice.powers.filter((power) => power === hero.picks[2]).length, 1);
  });

  it("stores empty picks in the middle but not at the end", () => {
    const picks = hero.picks.with(3, null).with(23, null).with(22, null);
    const names = hero.pickNames(picks);
    assert.equal(names.length, 22);
    assert.equal(names[3], EMPTY_PICK);
    const again = new Hero(ruleset, { ...hero.serialize(), powers: names });
    assert.equal(again.picks[3], null);
    assert.equal(again.level, 3);
    assert.deepEqual(again.picks.slice(4, 22), hero.picks.slice(4, 22));
  });
});

describe("picks", () => {
  const lunge = powerNamed(hero, "Lunge");
  const diffusion = powerNamed(hero, "Sonic Diffusion");
  const fireBall = powerNamed(hero, "Fire Ball");

  it("take one primary and one secondary power at level 1", () => {
    assert.equal(hero.canPick(lunge, 0), true);
    assert.equal(hero.canPick(lunge, 1), false);
    assert.equal(hero.canPick(diffusion, 1), true);
    assert.equal(hero.canPick(diffusion, 0), false);
    assert.equal(hero.canPick(fireBall, 0), false);
  });

  it("keep powers to their level", () => {
    const allowed = ruleset.power_levels.map((_, pick) => hero.canPick(fireBall, pick));
    const first = allowed.indexOf(true);
    assert.ok(ruleset.power_levels[first] >= ruleset.epic_level);
    assert.ok(allowed.slice(first).every(Boolean));
  });

  it("offer only what can fill the pick", () => {
    // Lunge is taken, so Barb Swipe is the only other level 1 primary power.
    assert.deepEqual(
      hero.choicesFor(0).map((power) => power.display_name),
      ["Barb Swipe"],
    );
    const empty = firstPicks(18);
    for (const power of empty.choicesFor(18)) {
      assert.ok(!empty.powers.includes(power));
      assert.ok(empty.canPick(power, 18));
    }
    // Fire Ball goes in the first empty pick at or past its level.
    const allowed = ruleset.power_levels.findIndex((_, pick) => hero.canPick(fireBall, pick));
    assert.ok(allowed > 0);
    assert.equal(empty.firstFreePick(fireBall), Math.max(18, allowed));
    assert.equal(hero.firstFreePick(fireBall), -1);
  });

  it("move by shifting the picks between", () => {
    const partial = firstPicks(23);
    // Taunt (level 47) moves to the empty level 49 pick.
    const moved = partial.movedPicks(22, 23)!;
    assert.equal(moved[22], null);
    assert.equal(moved[23], partial.picks[22]);
    // Moving it back up shifts the powers between down one pick.
    const back = partial.movedPicks(22, 20)!;
    assert.deepEqual(back.slice(20, 23), [partial.picks[22], partial.picks[20], partial.picks[21]]);
    assert.deepEqual(back.slice(0, 20), partial.picks.slice(0, 20));
  });

  it("don't move nothing, or to where a power can't go", () => {
    assert.equal(hero.movedPicks(4, 4), null);
    assert.equal(firstPicks(23).movedPicks(23, 0), null);
    // Fire Ball can't be a level 1 pick.
    assert.equal(hero.movedPicks(hero.picks.indexOf(fireBall), 0), null);
  });
});

describe("toggles", () => {
  const sprint = powerNamed(hero, "Sprint");
  const diffusion = powerNamed(hero, "Sonic Diffusion");
  const flow = powerNamed(hero, "Ultrasonic Flow");
  const lunge = powerNamed(hero, "Lunge");

  it("run autos always, clicks never, and toggles by default", () => {
    assert.equal(flow.type, PowerType.Auto);
    assert.equal(hero.isOn(flow), true);
    assert.equal(hero.isOn(lunge), false);
    assert.equal(hero.isOn(diffusion), true);
    assert.equal(hero.isOn(sprint), false);
  });

  it("switch back after switching twice", () => {
    const once = new Hero(ruleset, { ...hero.serialize(), toggled: hero.withToggled(diffusion) });
    assert.equal(once.isOn(diffusion), false);
    assert.deepEqual(once.withToggled(diffusion), []);
  });

  it("ignore autos and clicks without a lasting buff", () => {
    const loaded = new Hero(ruleset, { ...hero.serialize(), toggled: ["Lunge", "Supersonic_Flow"] });
    assert.equal(loaded.toggled.size, 0);
    assert.equal(loaded.isOn(flow), true);
  });

  it("count timed buff clicks as used until marked otherwise", () => {
    const hasten = powerNamed(hero, "Hasten");
    assert.equal(hasten.timedBuff, true);
    assert.equal(lunge.timedBuff, false);
    assert.equal(hero.isOn(hasten), true);
    const unused = new Hero(ruleset, { ...hero.serialize(), toggled: hero.withToggled(hasten) });
    assert.equal(unused.isOn(hasten), false);
    assert.deepEqual(unused.withToggled(hasten), []);
  });
});

describe("slots", () => {
  const lunge = powerNamed(hero, "Lunge");

  it("list set pieces by set in the set's order, then other pieces", () => {
    const hero2 = withSlots(hero, [
      slot(lunge, "crafted_damage"),
      slot(lunge, "crafted_hecatomb_c"),
      slot(lunge, "crafted_accuracy"),
      slot(lunge, "crafted_hecatomb_a"),
      slot(lunge, "attuned_kinetic_combat_b"),
    ]);
    assert.deepEqual(
      hero2.slotsFor(lunge).map((each) => each.enhancement!.name),
      ["crafted_hecatomb_a", "crafted_hecatomb_c", "attuned_kinetic_combat_b", "crafted_accuracy", "crafted_damage"],
    );
  });

  it("drop slots for powers not in the build and enhancements not in the data", () => {
    const loaded = new Hero(ruleset, {
      ...hero.serialize(),
      slots: [
        slot(lunge, "crafted_damage"),
        { power: "Fire_Blast", enhancement: 1, boosted: false },
        { power: "Lunge", enhancement: 0, boosted: false },
      ],
    });
    assert.deepEqual(
      loaded.slots.map((each) => each.enhancement!.name),
      ["crafted_damage"],
    );
  });

  it("are boosted +5 for IOs, +3 for specials, and not at all for attuned pieces", () => {
    assert.equal(maxBoost(ruleset.boosts.get("crafted_damage")!), 5);
    assert.equal(maxBoost(ruleset.boosts.get("dsync_damage_accuracy")!), 3);
    assert.equal(maxBoost(ruleset.boosts.get("attuned_luck_of_the_gambler_f")!), 0);
    const boosted = withSlots(hero, [
      { ...slot(lunge, "crafted_damage"), boosted: true },
      { ...slot(lunge, "attuned_luck_of_the_gambler_f"), boosted: true },
    ]).slotsFor(lunge);
    assert.deepEqual(
      boosted.map((each) => [each.enhancement!.name, each.boosted, each.levelLabel]),
      [
        ["attuned_luck_of_the_gambler_f", false, "50"],
        ["crafted_damage", true, "50+5"],
      ],
    );
  });

  it("are at the top of their set's range, up to the character's level", () => {
    const health = powerNamed(hero, "Health");
    // Miracle is a level 10 to 40 set.
    const miracle = (each: Hero) => each.slotsFor(health).find((s) => s.enhancement!.name === "crafted_miracle_f")!;
    assert.equal(miracle(hero).level, 40);
    assert.equal(miracle(firstPicks(18)).level, 34);
    assert.equal(miracle(firstPicks(10)).level, 17);
    // Basic IOs are at the character's level.
    const diffusion = firstPicks(18).slotsFor(powerNamed(hero, "Sonic Diffusion"));
    assert.ok(diffusion.length > 0 && diffusion.every((each) => each.enhancement!.isBasicIO && each.level === 34));
  });
});
