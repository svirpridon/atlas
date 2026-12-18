import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { ruleset } from "../data/index.ts";
import { Archetype, Ruleset, diversify } from "../rules";
import { PSIONIC_ARMOR, SPINES_SONIC, heroFrom, powerNamed, slot, withSlots } from "../test/builds.ts";
import { symbolOf } from "../avro/power.ts";
import { Hero } from "./index.ts";
import { RULE_OF_FIVE, buildPowers, setBonuses } from "./setbonuses.ts";
import { enhancementLevels, enhancementTotals, hitChance, powerStats, procChance } from "./stats.ts";
import { DAMAGE_TYPES, DEFAULT_FURY, computeTotals } from "./totals.ts";

// A power's numbers, the set bonuses the slotting earns, and the character's totals.

const hero = heroFrom(SPINES_SONIC);
const lunge = powerNamed(hero, "Lunge");
const near = (actual: number, expected: number, digits = 6) =>
  assert.ok(Math.abs(actual - expected) < 0.5 * 10 ** -digits, `${actual} isn't ${expected}`);
const slotted = (pieces: Array<string>) =>
  withSlots(
    hero,
    pieces.map((piece) => slot(lunge, piece)),
  ).slotsFor(lunge);

describe("enhancement totals", () => {
  it("diversify slotting past the game's limit", () => {
    const totals = enhancementTotals(ruleset, lunge, slotted(Array(6).fill("crafted_damage")));
    const raw = 6 * ruleset.boosts.get("crafted_damage")!.strengths(ruleset.strengthTables, 50).Damage;
    near(totals.Damage, diversify(raw, ruleset.diversification.default));
    assert.ok(totals.Damage < raw);
    assert.ok(totals.Damage > 1);
  });

  it("take boosters as 5% of the piece's strength each: +5 is 1.25 times", () => {
    const one = (boosted: boolean) => withSlots(hero, [{ ...slot(lunge, "crafted_damage"), boosted }]).slotsFor(lunge);
    const plain = enhancementTotals(ruleset, lunge, one(false)).Damage;
    near(plain, 0.424, 3);
    near(enhancementTotals(ruleset, lunge, one(true)).Damage, plain * 1.25);
  });

  it("leave out what the power doesn't take", () => {
    // An attack takes damage but not resistance.
    const totals = enhancementTotals(ruleset, lunge, slotted(["crafted_damage", "crafted_res_damage"]));
    assert.deepEqual(Object.keys(totals), ["Damage"]);
  });
});

describe("enhancement diversification levels", () => {
  const levelOf = (count: number) =>
    enhancementLevels(ruleset, lunge, slotted(Array(count).fill("crafted_damage"))).find((l) => l.type === "Damage")!;

  it("say when there's room, enough, or too much", () => {
    // A level 50 damage IO is 42.4%: one has room, two or three are near the cap, more is waste.
    assert.equal(levelOf(1).status, "room");
    assert.equal(levelOf(2).status, "good");
    assert.equal(levelOf(3).status, "over");
    assert.equal(levelOf(6).status, "over");
  });

  it("match the diversified totals", () => {
    const level = levelOf(3);
    near(level.effective, enhancementTotals(ruleset, lunge, slotted(Array(3).fill("crafted_damage"))).Damage);
    near(level.target, diversify(level.hardCap, ruleset.diversification.default));
  });

  it("leave out what nothing slotted enhances", () => {
    assert.deepEqual(enhancementLevels(ruleset, lunge, []), []);
  });
});

describe("what a power does for the character", () => {
  it("find effects nested inside others, in PvE only", () => {
    // Psionic Shield's resistances sit in a PvE-only child effect (and a PvP-only twin).
    const brute = heroFrom(PSIONIC_ARMOR);
    const shield = powerNamed(brute, "Psionic Shield");
    const resistance = (kinds: string) =>
      powerStats(ruleset, brute.archetype!, shield, []).find((each) => each.label === `Resistance (${kinds})`)!;
    near(resistance("F/C/T").base, 0.17);
    near(resistance("E/N").base, 0.255);
    near(resistance("P").base, 0.06375);
  });

  it("follow a power that redirects to another, and add a stat's parts", () => {
    // Consume Psyche's effects are in the power it redirects to: +50% regeneration, then
    // +35% for each foe (one here), for 45 seconds. That makes it a click you can mark used.
    const brute = heroFrom(PSIONIC_ARMOR);
    const consume = powerNamed(brute, "Consume Psyche");
    assert.ok(consume.timedBuff);
    const rows = powerStats(ruleset, brute.archetype!, consume, []);
    near(rows.find((each) => each.label === "Regeneration")!.base, 0.85);
    near(rows.find((each) => each.label === "Recovery")!.base, 0.15);
    assert.equal(rows.filter((each) => each.label === "Regeneration").length, 1);
  });
});

describe("power numbers", () => {
  const unslotted = powerStats(ruleset, hero.archetype!, lunge, []);
  const stat = (stats: typeof unslotted, label: string) => stats.find((each) => each.label === label)!;

  it("are the base numbers with nothing slotted", () => {
    for (const each of unslotted) {
      assert.equal(each.enhanced, each.base, each.label);
      assert.equal(each.total, each.enhanced, each.label);
    }
    assert.deepEqual(
      unslotted.map((each) => [each.label, each.format(each.base)]),
      [
        ["Hit chance vs +0", "75%"],
        ["Lethal damage", "45.05"],
        ["Toxic damage", "13.18"],
        ["Total damage", "58.23"],
        ["Recharge", "5.00s"],
        ["Endurance", "6.03"],
        ["Range", "7 ft"],
        ["Activation", "1.33s"],
      ],
    );
  });

  it("total the damage types", () => {
    const stats = powerStats(ruleset, hero.archetype!, lunge, hero.slotsFor(lunge));
    const total = stat(stats, "Total damage");
    for (const key of ["base", "enhanced", "total"] as const) {
      near(total[key], stat(stats, "Lethal damage")[key] + stat(stats, "Toxic damage")[key]);
    }
  });

  it("shorten recharge and endurance with slotting and global buffs", () => {
    const stats = powerStats(
      ruleset,
      hero.archetype!,
      lunge,
      slotted(["crafted_recharge", "crafted_endurance_discount"]),
      {
        damage: 0,
        accuracy: 0,
        recharge: 0.5,
        enduranceDiscount: 0.1,
      },
    );
    const recharge = stat(stats, "Recharge");
    const endurance = stat(stats, "Endurance");
    assert.ok(recharge.total < recharge.enhanced && recharge.enhanced < recharge.base);
    assert.ok(endurance.total < endurance.enhanced && endurance.enhanced < endurance.base);
    // Activation isn't enhanced.
    assert.equal(stat(stats, "Activation").total, stat(stats, "Activation").base);
  });

  it("stop at the archetype's damage and recharge caps", () => {
    const huge = { damage: 100, accuracy: 0, recharge: 100, enduranceDiscount: 0 };
    const stats = powerStats(ruleset, hero.archetype!, lunge, [], huge);
    const { damage_cap, recharge_cap } = hero.archetype!.limits;
    near(stat(stats, "Lethal damage").total, stat(stats, "Lethal damage").base * damage_cap);
    near(stat(stats, "Recharge").total, stat(stats, "Recharge").base / recharge_cap);
  });
});

const attacks = ["Lunge", "Spine Burst", "Impale", "Ripper", "Throw Spines", "Sonic Boom"].map((name) =>
  powerNamed(hero, name),
);
const hecatomb = ["a", "b", "c", "d", "e", "f"].map((letter) => `crafted_hecatomb_${letter}`);

describe("set bonuses", () => {
  it("come from enough of a set's pieces in one power", () => {
    const bonuses = (count: number) =>
      setBonuses(
        withSlots(
          hero,
          hecatomb.slice(0, count).map((piece) => slot(attacks[0], piece)),
        ),
      );
    assert.deepEqual(
      bonuses(6).map(({ bonus }) => bonus.min_boosts),
      [2, 3, 4, 5, 6],
    );
    assert.equal(bonuses(3).length, 2);
    assert.equal(bonuses(1).length, 0);
    // Spread over two powers, two pieces each are two 2-piece bonuses.
    const spread = setBonuses(
      withSlots(hero, [
        ...hecatomb.slice(0, 2).map((piece) => slot(attacks[0], piece)),
        ...hecatomb.slice(2, 4).map((piece) => slot(attacks[1], piece)),
      ]),
    );
    assert.deepEqual(
      spread.map(({ bonus, power }) => [bonus.min_boosts, power.display_name]),
      [
        [2, "Lunge"],
        [2, "Spine Burst"],
      ],
    );
  });

  it("include a unique piece's own bonus, crafted or attuned", () => {
    for (const piece of ["crafted_luck_of_the_gambler_f", "attuned_luck_of_the_gambler_f"]) {
      const [only, ...rest] = setBonuses(withSlots(hero, [slot(attacks[0], piece)]));
      assert.equal(rest.length, 0);
      assert.equal(only.bonus.piece, "crafted_luck_of_the_gambler_f");
      assert.equal(only.piece!.enhancement!.name, piece);
    }
  });

  it("count a unique piece's bonus once, however many are slotted", () => {
    const twice = withSlots(hero, [
      slot(attacks[0], "crafted_gladiators_armor_f"),
      slot(attacks[1], "attuned_gladiators_armor_f"),
    ]);
    const instances = setBonuses(twice).filter(({ bonus }) => bonus.id.endsWith("Gladiators_Armor_Def"));
    assert.deepEqual(
      instances.map(({ counted, uncounted }) => [counted, uncounted]),
      [
        [true, undefined],
        [false, "unique"],
      ],
    );
    const once = withSlots(hero, [slot(attacks[0], "crafted_gladiators_armor_f")]);
    const defense = (build: Hero) => computeTotals(build, "perma").sources.get("Defense") ?? [];
    assert.equal(defense(twice).length, defense(once).length);
  });

  it("count each bonus five times at most, in build order", () => {
    const capped = withSlots(
      hero,
      attacks.map((power) => slot(power, "attuned_luck_of_the_gambler_f")),
    );
    const instances = setBonuses(capped);
    assert.deepEqual(
      instances.map(({ counted }) => counted),
      [true, true, true, true, true, false],
    );
    const order = buildPowers(capped);
    const positions = instances.map(({ power }) => order.indexOf(power));
    assert.deepEqual(
      positions,
      [...positions].sort((a, b) => a - b),
    );
    // Totals count only five: 5 × 7.5% recharge.
    const recharge = computeTotals(capped, "perma")
      .sources.get("Recharge")!
      .filter(({ label }) => label.startsWith("Luck of the Gambler"));
    assert.equal(recharge.length, RULE_OF_FIVE);
    near(
      recharge.reduce((sum, { value }) => sum + value, 0),
      0.375,
    );
  });
});

describe("totals", () => {
  const totals = computeTotals(hero, "perma");
  const sum = (stat: string) => (totals.sources.get(stat) ?? []).reduce((acc, { value }) => acc + value, 0);

  it("give Brutes 2% damage for each point of Fury", () => {
    const at = (fury: number) => computeTotals(hero, "perma", fury).damage;
    near(at(100) - at(0), 2);
    near(at(50) - at(0), 1);
    assert.equal(at(DEFAULT_FURY), totals.damage);
  });

  it("count clicks like Hasten for their share of the time in average mode", () => {
    const average = computeTotals(hero, "average");
    assert.ok(average.recharge < totals.recharge);
    assert.ok(average.recharge > 0);
    // Powers that run all the time count the same either way.
    assert.deepEqual(average.resistance, totals.resistance);
  });

  it("stop a click's recharge at the archetype's cap when averaging its share of the time", () => {
    // An archetype whose recharge can't pass the base: Hasten's slotting can't shorten its cycle.
    const at = hero.archetype!;
    const slow = new Archetype(at.name, at.display_name, at.icon, at.tables, at.sets, {
      ...at.limits,
      recharge_cap: 1,
    });
    const r = ruleset;
    const capped = new Ruleset(
      r.revision,
      r._archetypes.map((each) => (each === at ? slow : each)),
      r._boosts,
      r.boostSets,
      r.strengthTables,
      r.diversification,
      r.power_levels,
      r.inherents,
      r.slot_levels,
      r.pool_levels,
      r.epic_level,
      r.incarnates,
      r.incarnate_boosts,
      r.incarnate_shifts,
    );
    const build = new Hero(capped, hero.serialize());
    const hasten = powerNamed(build, "Hasten");
    const part = (totals: ReturnType<typeof computeTotals>) =>
      totals.sources.get("Recharge")!.find(({ label }) => label === "Hasten")!.value;
    const duration = hasten.self.find(([stat]) => stat === "Recharge")![4];
    const share = duration / (hasten.activation_time + hasten.recharge_time);
    near(part(computeTotals(build, "average")), part(computeTotals(build, "perma")) * Math.min(1, share));
  });

  it("cap resistance at the archetype's limit", () => {
    assert.equal(totals.resistanceCap, hero.archetype!.limits.resistance_cap);
    for (const type of DAMAGE_TYPES) {
      assert.equal(totals.resistance[type], Math.min(totals.resistanceUncapped[type], totals.resistanceCap));
    }
    assert.equal(totals.maxHP <= totals.hpCap, true);
  });

  it("add defense to all to each type and position", () => {
    for (const [type, value] of Object.entries(totals.defense)) {
      near(value, sum(`Defense (${type})`) + sum("Defense (All)"));
    }
  });

  it("are what their sources add up to", () => {
    near(totals.toHit, sum("To Hit"));
    near(totals.accuracy, sum("Accuracy"));
    near(totals.enduranceDiscount, sum("Endurance discount"));
    near(totals.maxHP, Math.min(hero.archetype!.limits.hit_points + sum("Max HP"), totals.hpCap));
  });

  it("drop what a toggle gives when it's turned off", () => {
    const diffusion = powerNamed(hero, "Sonic Diffusion");
    const off = computeTotals(
      new Hero(ruleset, { ...hero.serialize(), toggled: hero.withToggled(diffusion) }),
      "perma",
    );
    assert.ok(off.resistanceUncapped.Smashing < totals.resistanceUncapped.Smashing);
    assert.ok(off.enduranceUse < totals.enduranceUse);
    assert.equal(
      off.sources.get("Resistance (Smashing)")!.some(({ label }) => label === "Sonic Diffusion"),
      false,
    );
  });

  it("drop a timed buff click marked unused, perma or averaged", () => {
    const hasten = powerNamed(hero, "Hasten");
    const unused = new Hero(ruleset, { ...hero.serialize(), toggled: hero.withToggled(hasten) });
    for (const mode of ["perma", "average"] as const) {
      const used = computeTotals(hero, mode);
      const without = computeTotals(unused, mode);
      assert.ok(without.recharge < used.recharge);
      assert.equal(
        without.sources.get("Recharge")?.some(({ label }) => label === "Hasten"),
        false,
      );
    }
  });

  it("are empty, but numbers, without an archetype", () => {
    const empty = computeTotals(
      new Hero(ruleset, { name: "", archetype: null, powersets: [], powers: [], slots: [] }),
      "perma",
    );
    assert.equal(empty.maxHP, 0);
    assert.equal(empty.recharge, 0);
    assert.equal(empty.sources.size, 0);
    assert.ok(Object.values(empty.defense).every((value) => value === 0));
    assert.ok(Number.isFinite(empty.endurancePerSecond));
  });
});

describe("hit chance", () => {
  it("follows the purple patch, accuracy, To Hit and the 5%/95% limits", () => {
    near(hitChance(0, 0, 1), 0.75);
    near(hitChance(4, 0, 1), 0.39);
    near(hitChance(4, 0, 1.95), 0.39 * 1.95);
    near(hitChance(3, 0.1, 1.5), (0.48 + 0.1) * 1.5);
    near(hitChance(0, 0, 2), 0.95);
    near(hitChance(7, -0.5, 1), 0.05);
  });

  it("closes the gap by the build's level shift", () => {
    const hero = heroFrom(SPINES_SONIC);
    const lunge = hero.powers.find((power) => power.display_name === "Lunge")!;
    const hit = (shift: number) =>
      powerStats(ruleset, hero.archetype!, lunge, [], { targetLevel: 4, levelShift: shift }).find((each) =>
        each.label.startsWith("Hit chance"),
      )!;
    near(hit(0).base, 0.39);
    near(hit(1).base, 0.48);
    assert.equal(hit(1).label, "Hit chance vs +4 (+1 shift)");
  });
});

describe("damage procs", () => {
  const sets = { name: "", archetype: "brute", powersets: ["super_strength", "willpower"], powers: [], slots: [] };
  const named = (name: string) => new Hero(ruleset, sets).primary!._powers.find((each) => each.display_name === name)!;
  const brute = new Hero(ruleset, {
    ...sets,
    powers: ["Jab", "Knockout Blow", "Foot Stomp"].map((name) => symbolOf(named(name))),
  });
  const ss = (name: string) => powerNamed(brute, name);
  const stats = (power: ReturnType<typeof ss>, pieces: Array<string>) =>
    powerStats(
      ruleset,
      brute.archetype!,
      power,
      withSlots(
        brute,
        pieces.map((piece) => slot(power, piece)),
      ).slotsFor(power),
    );
  const row = (all: ReturnType<typeof stats>, label: string) => all.find((stat) => stat.label === label)!;
  // A damage row's proc, by name: its chance and damage, shown on hover.
  const proc = (all: ReturnType<typeof stats>, label: string, name: string) =>
    row(all, label).procs!.find((share) => share.name === name)!;
  // A level 50 Mako's Bite does 71.75 lethal, 3.5 times a minute.
  const mako = 107.0897 * 0.67;

  it("add their damage times their chance per hit, from the power's own recharge and activation", () => {
    const jab = ss("Jab");
    const plain = row(stats(jab, []), "Smashing damage").enhanced;
    const all = stats(jab, ["crafted_makos_bite_f"]);
    const chance = (3.5 * (jab.recharge_time + jab.activation_time)) / 60;
    near(proc(all, "Lethal damage", "Mako's Bite").chance, Math.max(chance, 0.1025), 4);
    near(row(all, "Lethal damage").enhanced, mako * Math.max(chance, 0.1025), 2);
    near(row(all, "Lethal damage").base, 0);
    near(row(all, "Total damage").enhanced, plain + mako * Math.max(chance, 0.1025), 2);
  });

  it("go off less often with recharge slotted in the power, never under 5% + 1.5% a PPM nor over 90%", () => {
    const blow = ss("Knockout Blow");
    near(proc(stats(blow, ["crafted_makos_bite_f"]), "Lethal damage", "Mako's Bite").chance, 0.9);
    // Twice as fast: 20s / 2 + 2.23s activation.
    near(procChance(blow, 3.5, 1, 1), (3.5 * (20 / 2 + 2.23)) / 60);
    near(procChance(ss("Jab"), 3.5, 1, 10), 0.05 + 0.015 * 3.5);
    // Older procs have a flat chance.
    near(procChance(blow, 0, 0.2, 0), 0.2);
  });

  it("spread thinner in an area power", () => {
    const stomp = ss("Foot Stomp");
    const factor = (1 + 0.15 * 15) * 0.75 + 0.25;
    const chance = (4.5 * (stomp.recharge_time + stomp.activation_time)) / (60 * factor);
    near(proc(stats(stomp, ["crafted_armageddon_f"]), "Fire damage", "Armageddon").chance, chance, 4);
  });

  it("go off from a pseudopet every 10 seconds of its life, by its area (Sonic Boom)", () => {
    const sets = { name: "", archetype: "brute", powersets: ["battle_axe", "sonic_aura"], powers: [], slots: [] };
    const boom = new Hero(ruleset, sets).secondary!._powers.find((power) => power.display_name === "Sonic Boom")!;
    // Its pseudopet hits all within 15 feet, and lives 4 seconds: one chance.
    assert.deepEqual(boom.pseudopet, [15, 4]);
    near(procChance(boom, 3.5, 1, 0), (3.5 * 10) / (60 * ((1 + 0.15 * 15) * 0.75 + 0.25)));
    assert.ok(boom.hit_check);
  });
});
