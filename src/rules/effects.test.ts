import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { ruleset } from "../data/index.ts";
import type { Power } from "./index.ts";

// What the data script loads from the game's power files: damage and effects on the
// character, through the ways powers hand their work off to others.

const all = new Map<string, Power>();
for (const archetype of ruleset.archetypes.values()) {
  for (const set of archetype.powersets.values()) {
    for (const power of set._powers) {
      all.set(power.full_name, power);
    }
  }
}
for (const power of ruleset.incarnates.flatMap((slot) => slot._powers)) {
  all.set(power.full_name, power);
}
const power = (name: string) => {
  const found = all.get(name);
  assert.ok(found, name);
  return found;
};
const brute = ruleset.archetypes.get("brute")!;
const damage = (name: string) =>
  power(name).damage.reduce((sum, [, table, scale]) => sum - (brute.tables[table] ?? NaN) * scale, 0);

describe("loaded effects", () => {
  it("evaluate damage formulas (Boxing's bonus for other Fighting powers starts at none)", () => {
    assert.deepEqual(power("Pool.Fighting.Boxing").damage, [["Smashing", "Melee_Damage", 0.76, true]]);
  });

  it("follow powers run on the target (Head Splitter's hit)", () => {
    assert.ok(damage("Brute_Melee.Broad_Sword.Head_Splitter") > 100);
  });

  it("count pseudopets' damage over their life, but not chain jumps to other foes", () => {
    assert.ok(damage("Brute_Defense.Fiery_Aura.Burn") > 100);
    assert.equal(power("Incarnate.Judgement.Ion_Core_Final_Judgement").damage.length, 1);
  });

  it("count a pseudopet summoned on the caster's own spot (Sonic Boom)", () => {
    assert.deepEqual(power("Brute_Defense.Sonic_Aura.Sonic_Boom").damage, [["Energy", "Melee_Damage", 0.933, true]]);
  });

  it("take damage auras that only stop while the caster is mezzed", () => {
    assert.ok(damage("Brute_Melee.Electrical_Melee.Lightning_Clap") > 0);
  });

  it("rate formulas on the caster's health at full health (Gamma Boost)", () => {
    const stats = power("Brute_Defense.Radiation_Armor.Gamma_Boost").self.map(([stat, , scale]) => [stat, scale]);
    assert.deepEqual(stats.sort(), [
      ["Recovery", 0.36],
      ["Regeneration", 0.05],
    ]);
  });

  it("leave out crashes, even ones run as powers (Power Surge)", () => {
    const surge = power("Brute_Defense.Electric_Armor.Power_Surge");
    assert.ok(surge.self.every(([stat, , scale]) => !(stat === "Regeneration" && scale < 0)));
  });

  it("mark powers that roll to hit", () => {
    assert.equal(power("Pool.Fighting.Boxing").hit_check, true);
    assert.equal(power("Brute_Defense.Radiation_Armor.Gamma_Boost").hit_check, false);
  });
});
