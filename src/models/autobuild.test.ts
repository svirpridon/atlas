import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { symbolOf } from "../avro/power.ts";
import { buildStats } from "../data/autobuild.ts";
import { ruleset } from "../data/index.ts";
import { EpicPowerSet, PoolPowerSet } from "../rules";
import { slot } from "../test/builds.ts";
import { autoBuild } from "./autobuild.ts";
import { Hero } from "./index.ts";

const problems = (hero: Hero) =>
  [...hero.validation.picks.values(), ...hero.validation.powersets.values(), ...hero.validation.slots.values()].flat();

const brute = (
  powersets: Array<string>,
  extra: Partial<{ powers: Array<string>; slots: ReturnType<typeof slot>[] }> = {},
) => new Hero(ruleset, { name: "Test", archetype: "brute", powersets, powers: [], slots: [], ...extra });

describe("make a basic build", () => {
  it("fills in a whole, valid build around the sets picked", () => {
    const hero = brute(["super_strength", "willpower", "experimentation", "speed"]);
    const built = new Hero(ruleset, autoBuild(ruleset, buildStats, hero)!);
    assert.deepEqual(problems(built), []);
    assert.equal(built.picks.filter((power) => power === null).length, 0);
    assert.equal(built.name, "Test");
    const names = built.powersets.map((set) => set.name);
    assert.ok(names.includes("experimentation") && names.includes("speed"));
    assert.equal(built.powersets.filter((set) => set instanceof PoolPowerSet).length, 4);
    assert.equal(built.powersets.filter((set) => set instanceof EpicPowerSet).length, 1);
  });

  it("keeps the powers and slotting picked", () => {
    const start = brute(["super_strength", "willpower"]);
    const jab = start.primary!._powers.find((power) => power.display_name === "Jab")!;
    const slots = [slot(jab, "crafted_accuracy"), slot(jab, "crafted_damage")];
    const hero = brute(["super_strength", "willpower"], { powers: [symbolOf(jab)], slots });
    const built = new Hero(ruleset, autoBuild(ruleset, buildStats, hero)!);
    assert.ok(built.powers.includes(jab));
    assert.deepEqual(
      built.slotsFor(jab).map((each) => each.serialize()),
      slots,
    );
  });

  it("needs a primary and secondary that can go together", () => {
    assert.equal(autoBuild(ruleset, buildStats, brute(["super_strength"])), null);
    assert.equal(autoBuild(ruleset, buildStats, brute(["katana", "shield_defense"])), null);
  });

  it("keeps to the rule of five as the build counts it", () => {
    // Its favorite slottings give one resistance bonus six times; the build is reslotted.
    const hero = new Hero(ruleset, {
      name: "",
      archetype: "dominator",
      powersets: ["fire_control", "energy_assault"],
      powers: [],
      slots: [],
    });
    assert.deepEqual(problems(new Hero(ruleset, autoBuild(ruleset, buildStats, hero)!)), []);
  });
});
