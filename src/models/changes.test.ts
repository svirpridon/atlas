import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { SPINES_SONIC_FULL, heroFrom, powerNamed, slot, withSlots } from "../test/builds.ts";
import { describeKinds } from "./stats.ts";
import { computeTotals, typedChanges } from "./totals.ts";

describe("folded defense and resistance changes", () => {
  const hero = heroFrom(SPINES_SONIC_FULL);
  const before = computeTotals(hero, "perma");
  const changed = (...added: Array<[string, string]>) =>
    typedChanges(
      before,
      computeTotals(
        withSlots(hero, [
          ...hero.serialize().slots,
          ...added.map(([power, piece]) => slot(powerNamed(hero, power), piece)),
        ]),
        "perma",
      ),
    );

  it("folds a bonus to every defense into one change to all", () => {
    const changes = changed(["Combat Jumping", "crafted_gladiators_armor_f"]);
    assert.equal(changes.length, 1);
    assert.equal(changes[0].stat, "Defense");
    assert.equal(describeKinds(changes[0].kinds), "All");
    assert.ok(Math.abs(changes[0].delta - 0.03) < 1e-9);
  });

  it("reports nothing when nothing changes", () => {
    assert.deepEqual(changed(), []);
  });
});
