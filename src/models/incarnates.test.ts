import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { ruleset } from "../data/index.ts";
import { decodeBuild, encodeBuild } from "../avro/index.ts";
import { incarnateSymbols } from "../avro/incarnate.ts";
import { SPINES_SONIC, heroFrom } from "../test/builds.ts";
import { Hero } from "./index.ts";
import { computeTotals } from "./totals.ts";
import { enhancementTotals } from "./stats.ts";

describe("incarnates", () => {
  const hero = heroFrom(SPINES_SONIC);
  const slot = (name: string) => ruleset.incarnates.find((each) => each.display_name === name)!;

  it("offer only tier 4 powers, a core and a radial per tree", () => {
    assert.deepEqual(
      ruleset.incarnates.map((each) => each.display_name),
      ["Alpha", "Judgement", "Interface", "Lore", "Destiny", "Hybrid"],
    );
    for (const each of ruleset.incarnates) {
      assert.ok(each._powers.length >= 8 && each._powers.length % 2 === 0, each.display_name);
      assert.ok(
        each._powers.every((power) => power.icon.endsWith("_veryrare.png")),
        each.display_name,
      );
    }
  });

  it("have a stored id for every power", () => {
    for (const power of ruleset.incarnates.flatMap((each) => each._powers)) {
      assert.ok(incarnateSymbols.indexOf(power.full_name) > 0, power.full_name);
    }
  });

  it("keep one power per slot, replacing or emptying it", () => {
    const alpha = slot("Alpha");
    const [core, radial] = alpha._powers;
    const lore = slot("Lore")._powers[0];
    const one = new Hero(ruleset, { ...hero.serialize(), incarnates: hero.withIncarnate(alpha, core) });
    const two = new Hero(ruleset, { ...one.serialize(), incarnates: one.withIncarnate(slot("Lore"), lore) });
    const swapped = new Hero(ruleset, { ...two.serialize(), incarnates: two.withIncarnate(alpha, radial) });
    assert.deepEqual([...swapped.incarnates.values()], [radial, lore]);
    const emptied = new Hero(ruleset, { ...swapped.serialize(), incarnates: swapped.withIncarnate(alpha, null) });
    assert.deepEqual([...emptied.incarnates.values()], [lore]);
  });

  it("drop powers that don't exist, and a second power for a slot", () => {
    const [core, radial] = slot("Alpha")._powers;
    const loaded = new Hero(ruleset, {
      ...hero.serialize(),
      incarnates: ["Incarnate.Alpha.Nonsense", core.full_name, radial.full_name],
    });
    assert.deepEqual([...loaded.incarnates.values()], [core]);
  });

  it("count Hybrid's toggle in the totals, but not Destiny's click", () => {
    const hybrid = slot("Hybrid");
    const core = hybrid._powers.find((power) => power.display_name === "Melee Core Embodiment")!;
    const destiny = slot("Destiny")._powers[0];
    const before = computeTotals(hero, "perma");
    const withCore = new Hero(ruleset, { ...hero.serialize(), incarnates: hero.withIncarnate(hybrid, core) });
    const both = new Hero(ruleset, {
      ...withCore.serialize(),
      incarnates: withCore.withIncarnate(slot("Destiny"), destiny),
    });
    const after = computeTotals(both, "perma");
    // 16.08% for the character, and 0.99% for the one foe around it by default.
    assert.ok(Math.abs(after.resistanceUncapped.Fire - before.resistanceUncapped.Fire - 0.1707) < 1e-9);
    assert.ok(after.regeneration > before.regeneration);
    assert.ok(!after.sources.get("Defense (All)")?.some((source) => source.label === destiny.display_name));
  });

  it("turn on and off, Destiny starting off, and keep that in a link", () => {
    const hybrid = slot("Hybrid");
    const core = hybrid._powers.find((power) => power.display_name === "Melee Core Embodiment")!;
    const destiny = slot("Destiny")._powers.find((power) => power.display_name === "Barrier Core Epiphany")!;
    const alpha = slot("Alpha")._powers[0];
    const incarnates = [alpha.full_name, destiny.full_name, core.full_name];
    const chosen = new Hero(ruleset, { ...hero.serialize(), incarnates });
    assert.deepEqual([chosen.isOn(alpha), chosen.isOn(destiny), chosen.isOn(core)], [true, false, true]);

    let flipped = chosen;
    for (const power of [alpha, destiny, core]) {
      flipped = new Hero(ruleset, { ...flipped.serialize(), toggled: flipped.withToggled(power) });
    }
    const loaded = new Hero(ruleset, decodeBuild(encodeBuild(flipped.serialize()))!);
    assert.deepEqual([loaded.isOn(alpha), loaded.isOn(destiny), loaded.isOn(core)], [false, true, false]);
    // Picked powers' toggles still land on the right powers.
    assert.deepEqual(loaded.serialize().toggled!.sort(), flipped.serialize().toggled!.sort());

    const off = computeTotals(loaded, "perma");
    assert.ok(!off.sources.get("Resistance (Fire)")?.some((source) => source.label === core.display_name));
    assert.ok(off.sources.get("Defense (Melee)")?.some((source) => source.label === destiny.display_name));
  });

  it("add Alpha's boost to every power that takes it, partly past diversification", () => {
    const alpha = slot("Alpha");
    const musculature = alpha._powers.find((power) => power.display_name === "Musculature Core Paragon")!;
    assert.deepEqual(ruleset.incarnate_boosts[musculature.full_name][0], ["Damage", 0.15, 0.3]);
    const lunge = hero.powers.find((power) => power.display_name === "Lunge")!;
    const withAlpha = new Hero(ruleset, { ...hero.serialize(), incarnates: hero.withIncarnate(alpha, musculature) });
    const off = enhancementTotals(ruleset, lunge, [], []).Damage ?? 0;
    const unslotted = enhancementTotals(ruleset, lunge, [], withAlpha.alphaBoosts).Damage;
    assert.ok(Math.abs(unslotted - off - 0.45) < 1e-9, "an unslotted power gets all of it");
    // Slotted past the cap, the capped part mostly goes to waste; the rest is added in full.
    const slots = withAlpha.slotsFor(lunge);
    const slotted = enhancementTotals(ruleset, lunge, slots).Damage;
    const boosted = enhancementTotals(ruleset, lunge, slots, withAlpha.alphaBoosts).Damage;
    assert.ok(boosted - slotted >= 0.3 && boosted - slotted < 0.45);
    // Turned off, it adds nothing.
    const turnedOff = new Hero(ruleset, { ...withAlpha.serialize(), toggled: withAlpha.withToggled(musculature) });
    assert.deepEqual(turnedOff.alphaBoosts, []);
  });

  it("load every Judgement's damage, Destiny's buffs and Hybrid's always-on parts", () => {
    const tables = hero.archetype!.tables;
    for (const power of slot("Judgement")._powers) {
      const damage = power.damage.reduce((sum, [, table, scale]) => sum + (tables[table] ?? 0) * scale, 0);
      assert.ok(damage < -400, `${power.display_name} does ${damage}`);
    }
    for (const power of [...slot("Destiny")._powers, ...slot("Hybrid")._powers]) {
      assert.ok(power.self.length > 0, power.display_name);
      for (const [stat, table] of power.self) {
        assert.ok(table in tables, `${power.display_name}: ${stat} uses ${table}`);
      }
    }
  });

  it("leave crashes out of a power's buff", () => {
    const overload = [...ruleset.archetypes.get("brute")!.powersets.values()]
      .flatMap((set) => set._powers)
      .find((power) => power.full_name === "Brute_Defense.Energy_Aura.Overload")!;
    assert.ok(overload.self.length > 0);
    assert.ok(overload.self.every(([stat, , scale]) => stat !== "Recovery" || scale > 0));
  });

  it("count per-foe effects for each foe around the character, up to the power's limit", () => {
    const hybrid = slot("Hybrid");
    const core = hybrid._powers.find((power) => power.display_name === "Melee Core Embodiment")!;
    const withCore = new Hero(ruleset, { ...hero.serialize(), incarnates: hero.withIncarnate(hybrid, core) });
    const fire = (foes: number) =>
      computeTotals(withCore, "perma", undefined, { level: 4, incarnateContent: false, foes }).resistanceUncapped.Fire;
    const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} vs ${b}`);
    near(fire(10) - fire(0), 0.099);
    near(fire(20), fire(10));
  });
});
