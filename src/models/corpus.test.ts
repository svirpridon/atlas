import assert from "node:assert/strict";
import { readdirSync } from "fs";
import { describe, it } from "node:test";

import { decodeBuild, encodeBuild } from "../avro/index.ts";
import { ruleset } from "../data/index.ts";
import { readMidsBuild } from "../test/mids.ts";
import { Hero } from "./index.ts";
import { computeTotals } from "./totals.ts";

// Checks the builder against a folder of real Mids Reborn builds, when there is one:
//   ATLAS_MIDS_BUILDS=<folder of .mbd files> npm test
// Skipped otherwise (as in CI: the builds aren't ours to commit).
const folder = process.env.ATLAS_MIDS_BUILDS;

describe("real builds", { skip: !folder && "set ATLAS_MIDS_BUILDS to a folder of Mids builds" }, () => {
  const heroes = readdirSync(folder ?? ".")
    .filter((name) => name.endsWith(".mbd"))
    .map((name) => readMidsBuild(`${folder}/${name}`))
    .filter((build) => build !== null)
    .map((build) => new Hero(ruleset, build))
    // Builds with picks we couldn't place (renamed or removed powers) aren't the builder's to judge.
    .filter((hero) => !hero.picks.includes(null));

  it("validate, total up and round-trip through a link", (t) => {
    assert.ok(heroes.length > 0);
    let clean = 0;
    for (const hero of heroes) {
      const { picks, powersets, slots } = hero.validation;
      clean += picks.size + powersets.size + slots.size === 0 ? 1 : 0;
      for (const mode of ["perma", "average"] as const) {
        const totals = computeTotals(hero, mode);
        for (const value of [
          totals.maxHP,
          totals.recharge,
          totals.endurancePerSecond,
          ...Object.values(totals.defense),
        ]) {
          assert.ok(Number.isFinite(value), `${hero.name}: a total isn't a number`);
        }
      }
      const again = new Hero(ruleset, decodeBuild(encodeBuild(hero.serialize()))!);
      assert.deepEqual(again.serialize(), hero.serialize(), `${hero.name} changes through a link`);
    }
    t.diagnostic(`${clean} of ${heroes.length} complete builds have nothing to flag`);
    // Most real builds were made in a planner that enforces the game's rules.
    assert.ok(clean / heroes.length > 0.8, `only ${clean} of ${heroes.length} builds are clean`);
  });
});
