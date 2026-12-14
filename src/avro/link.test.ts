import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { ruleset } from "../data/index.ts";
import { Hero } from "../models/index.ts";
import { SPINES_SONIC, SPINES_SONIC_FULL, heroFrom, powerNamed } from "../test/builds.ts";
import { Build, decodeBuild, encodeBuild, enhancementId, enhancementName } from "./index.ts";
import { EMPTY_PICK } from "./power.ts";

describe("build links", () => {
  const hero = heroFrom(SPINES_SONIC_FULL);

  it("decode links made before toggles were stored", () => {
    assert.deepEqual(decodeBuild(SPINES_SONIC_FULL)!.toggled ?? [], []);
    assert.ok(hero.powers.length > 20);
  });

  it("decode links made before incarnates were stored", () => {
    assert.deepEqual(decodeBuild(SPINES_SONIC)!.incarnates, []);
    assert.equal(heroFrom(SPINES_SONIC).powers.length, 24);
  });

  it("round-trip a build", () => {
    const again = new Hero(ruleset, decodeBuild(encodeBuild(hero.serialize()))!);
    assert.deepEqual(again.serialize(), hero.serialize());
  });

  it("keep toggles turned the other way from their default", () => {
    const sprint = powerNamed(hero, "Sprint");
    const hover = powerNamed(hero, "Hover");
    assert.equal(hero.isOn(sprint), false);
    assert.equal(hero.isOn(hover), true);
    const sprinting = new Hero(ruleset, { ...hero.serialize(), toggled: hero.withToggled(sprint) });
    const both = new Hero(ruleset, { ...sprinting.serialize(), toggled: sprinting.withToggled(hover) });
    const loaded = new Hero(ruleset, decodeBuild(encodeBuild(both.serialize()))!);
    assert.equal(loaded.isOn(sprint), true);
    assert.equal(loaded.isOn(hover), false);
  });
});

const roundTrip = (build: Build) => decodeBuild(encodeBuild(build));

describe("link encoding", () => {
  const hero = heroFrom(SPINES_SONIC);

  it("uses only URL-safe characters", () => {
    for (const build of [hero.serialize(), { name: "", archetype: null, powersets: [], powers: [], slots: [] }]) {
      assert.match(encodeBuild(build), /^[az][A-Za-z0-9_-]*$/);
    }
  });

  it("round-trips a build with no archetype", () => {
    const build: Build = {
      name: "Nobody",
      archetype: null,
      powersets: [],
      powers: [],
      slots: [],
      toggled: [],
      incarnates: [],
    };
    assert.deepEqual(roundTrip(build), build);
  });

  it("keeps each slot's boost, past the first byte of flags", () => {
    const build = hero.serialize();
    assert.ok(build.slots.length > 16);
    // An irregular pattern, so a flag landing on the wrong slot shows.
    const slots = build.slots.map((slot, i) => ({ ...slot, boosted: i % 3 === 0 || i === build.slots.length - 1 }));
    assert.deepEqual(roundTrip({ ...build, slots })!.slots, slots);
  });

  it("keeps empty picks in the middle of the build", () => {
    const build = hero.serialize();
    const powers = build.powers.with(3, EMPTY_PICK).with(10, EMPTY_PICK);
    assert.deepEqual(roundTrip({ ...build, powers })!.powers, powers);
  });

  it("keeps inherent toggles as well as picked ones", () => {
    const build = { ...hero.serialize(), toggled: ["Sprint", "Quills"] };
    assert.deepEqual(roundTrip(build)!.toggled!.sort(), ["Quills", "Sprint"]);
  });

  it("keeps incarnate powers", () => {
    const incarnates = ["Incarnate.Alpha.Musculature_Core_Paragon", "Incarnate.Hybrid.Melee_Genome_9"];
    assert.deepEqual(roundTrip({ ...hero.serialize(), incarnates })!.incarnates, incarnates);
  });

  it("turns anything that isn't a link into null", () => {
    for (const hash of ["", "q", "qAAAA", "z", "zzzz", "a!!!", "z" + "A".repeat(40)]) {
      assert.equal(decodeBuild(hash), null, JSON.stringify(hash));
    }
  });
});

describe("enhancement ids", () => {
  it("give every enhancement an id that names it", () => {
    for (const name of ruleset.boosts.keys()) {
      const id = enhancementId(name);
      assert.ok(id > 0, `${name} has no id`);
      assert.equal(enhancementName(id), name);
    }
  });

  it("store unknown enhancements as empty", () => {
    assert.equal(enhancementId("not_an_enhancement"), 0);
    assert.equal(enhancementName(0), "");
    assert.equal(enhancementName(1e9), "");
  });
});

// A Dominator's Fire Mastery Rain of Fire and Fiery Assault Fire Blast are both "Fire_Blast" in
// the game: a build stores the epic's by its full name.
describe("powers with the same name", () => {
  const picks = (...powers: Array<[number, string]>) => {
    const all = ruleset.power_levels.map(() => EMPTY_PICK);
    for (const [i, power] of powers) {
      all[i] = power;
    }
    return all;
  };
  const dominator = (secondary: string, powers: Array<string>): Build => ({
    name: "",
    archetype: "dominator",
    powersets: ["earth_control", secondary, "fire_mastery_dominator"],
    powers,
    slots: [],
  });
  const names = (hero: Hero) => hero.powers.map((power) => power.display_name);

  it("keep both in one build", () => {
    const hero = new Hero(
      ruleset,
      dominator("fiery_assault", picks([0, "Stone_Prison"], [1, "Flares"], [3, "Fire_Blast"])),
    );
    const rain = hero.powersets[2]._powers.find((power) => power.display_name === "Rain of Fire")!;
    const added = new Hero(ruleset, { ...hero.serialize(), powers: hero.pickNames(hero.picks.with(18, rain)) });
    const loaded = new Hero(ruleset, decodeBuild(encodeBuild(added.serialize()))!);
    assert.deepEqual(names(loaded), ["Stone Prison", "Flares", "Fire Blast", "Rain of Fire"]);
  });

  it("read links saved before the epic's was renamed", () => {
    const old = (secondary: string) =>
      new Hero(ruleset, dominator(secondary, picks([0, "Stone_Prison"], [18, "Fire_Blast"])));
    assert.deepEqual(names(old("icy_assault")), ["Stone Prison", "Rain of Fire"]);
    // With Fiery Assault too, the old name was always its Fire Blast.
    assert.deepEqual(names(old("fiery_assault")), ["Stone Prison", "Fire Blast"]);
  });
});
