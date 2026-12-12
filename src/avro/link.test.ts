import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { ruleset } from "../data/index.ts";
import { Hero } from "../models/index.ts";
import { SPINES_SONIC_FULL, heroFrom, powerNamed } from "../test/builds.ts";
import { decodeBuild, encodeBuild } from "./index.ts";

describe("build links", () => {
  const hero = heroFrom(SPINES_SONIC_FULL);

  it("decode links made before toggles were stored", () => {
    assert.deepEqual(decodeBuild(SPINES_SONIC_FULL)!.toggled ?? [], []);
    assert.ok(hero.powers.length > 20);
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
