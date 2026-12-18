import { Power, PowerType, acceptsBoost, foeCount } from "../rules";
import type { Hero } from "./index.ts";
import { buildPowers } from "./setbonuses.ts";
import { DAMAGE_TYPES, GlobalBuffs, POSITIONS, enhancementTotals } from "./stats.ts";

// The character's numbers at level 50: what the in-game Combat Attributes window shows, from
// the powers that are running, their slotting and the set bonuses.

// How a click power whose effect lasts a while (Hasten, Build Up) counts: always up, or its
// share of the time it's up (duration over the time between uses).
export type ClickMode = "perma" | "average";

export { DAMAGE_TYPES, POSITIONS };

// One power or set bonus's part of a stat, for showing where a number comes from.
export interface Source {
  label: string;
  value: number;
}

export interface Totals {
  // By damage type and position, as fractions (0.45 is 45%).
  defense: Record<string, number>;
  // By damage type, capped at the archetype's limit; uncapped alongside.
  resistance: Record<string, number>;
  resistanceUncapped: Record<string, number>;
  resistanceCap: number;
  // Resistance to defense debuffs, as a fraction: how much of a -Defense attack still lands.
  defenseDebuffResistance: number;
  // Bonuses over the base, as fractions (capped where the game caps them).
  damage: number;
  toHit: number;
  accuracy: number;
  recharge: number;
  // Hit points and how fast they come back.
  maxHP: number;
  hpCap: number;
  // Absorb shields' hit points (powers like Rime Ice and Ablative Carapace), up to a cap.
  absorb: number;
  absorbCap: number;
  regeneration: number; // over the base (1.5 is +150%)
  hpPerSecond: number;
  // Endurance: how much, how fast it comes back, and what the running toggles use.
  maxEndurance: number;
  recovery: number; // over the base
  endurancePerSecond: number;
  enduranceUse: number; // per second
  // Global endurance cost reduction (set bonuses), over the base.
  enduranceDiscount: number;
  // The foes attacks are rated against, and how far level shifts close the gap to them.
  target: Target;
  levelShift: number;
  // What makes up each stat ("Defense (Melee)", "Recharge", ...), by source.
  sources: Map<string, Array<Source>>;
}

// Clicks' cycles depend on global recharge, which clicks like Hasten raise: settle it.
const SETTLE = 20;

// A Brute's Fury when nothing says otherwise: a Brute that's fighting, not one at full Fury.
export const DEFAULT_FURY = 90;

// The foes the character fights: how many levels above it (before level shifts), whether
// it's incarnate content, where Destiny's and Lore's shifts count, and how many are around
// it, for what comes per foe (Consume Psyche's regeneration, Hybrid Melee's resistance).
export interface Target {
  level: number;
  incarnateContent: boolean;
  foes: number;
}

// Level 50 content is mostly fought at +4. One foe counts per-foe buffs once, as for a
// single-target fight.
export const DEFAULT_TARGET: Target = { level: 4, incarnateContent: false, foes: 1 };

export function computeTotals(
  hero: Hero,
  mode: ClickMode,
  fury: number = DEFAULT_FURY,
  target: Target = DEFAULT_TARGET,
): Totals {
  const archetype = hero.archetype;
  const limits = archetype?.limits;
  const sources = new Map<string, Array<Source>>();
  // Parts of one stat from one source (Consume Psyche's regeneration, then more per foe)
  // are listed as one.
  const add = (stat: string, label: string, value: number) => {
    if (value) {
      const list = sources.get(stat) ?? [];
      const same = list.findIndex((source) => source.label === label);
      sources.set(
        stat,
        same < 0 ? [...list, { label, value }] : list.with(same, { label, value: list[same].value + value }),
      );
    }
  };
  const sum = (stat: string) => (sources.get(stat) ?? []).reduce((total, { value }) => total + value, 0);

  if (archetype && limits) {
    // Set bonuses, within the rule of five. Max HP and endurance bonuses are shares of the base.
    for (const { bonus, set, power, counted } of hero.setBonuses) {
      if (!counted) {
        continue;
      }
      for (const [stat, value] of bonus.stats) {
        const amount =
          stat === "Max HP"
            ? value * limits.hit_points
            : stat === "Max endurance"
              ? value * limits.max_endurance
              : value;
        add(stat, `${set.display_name} (${power.display_name})`, amount);
      }
    }

    if (limits.fury_damage) {
      add("Damage", `Fury (${fury})`, fury * limits.fury_damage);
    }

    // Pieces that do something just by being slotted (Numina's +Regeneration, Kismet's +To Hit).
    for (const power of buildPowers(hero)) {
      for (const slot of hero.slotsFor(power)) {
        for (const [stat, value] of slot.enhancement?.globals ?? []) {
          add(stat, `${slot.enhancement!.display_name} (${power.display_name})`, value);
        }
      }
    }

    // Powers. Running ones (autos, toggles that are on) count fully; clicks in use by mode.
    // Incarnates count too, while they're on (see Hero.isOn).
    const powers = [...buildPowers(hero), ...hero.incarnates.values()].map((power) => ({
      power,
      enhancement: enhancementTotals(hero.rules, power, hero.slotsFor(power), hero.alphaBoosts),
    }));
    const effects = (power: Power, enhancement: Record<string, number>, share: (duration: number) => number) => {
      for (const effect of power.self) {
        const [stat, table, scale, type, duration] = effect;
        const times = foeCount(effect, target.foes);
        const on = !hero.isOn(power) ? 0 : duration > 0 ? share(duration) : power.type === PowerType.Click ? 0 : 1;
        if (!on) {
          continue;
        }
        const boost = acceptsBoost(power, type) ? (enhancement[type] ?? 0) : 0;
        add(stat, power.display_name, (archetype.tables[table] ?? 0) * scale * (1 + boost) * on * times);
      }
    };
    // Running powers first, then clicks: a click's share of uptime needs global recharge,
    // which clicks (Hasten) raise, so their part is worked out again until it settles.
    for (const { power, enhancement } of powers) {
      if (power.type !== PowerType.Click) {
        effects(power, enhancement, () => 0);
      }
    }
    const steady = new Map(sources);
    let recharge = Math.min(sum("Recharge"), limits.recharge_cap - 1);
    for (let i = 0; i < SETTLE; i++) {
      sources.clear();
      steady.forEach((value, key) => sources.set(key, value));
      for (const { power, enhancement } of powers) {
        if (power.type === PowerType.Click) {
          // Its own slotting and global recharge together, up to the archetype's cap.
          const speed = Math.min(Math.max(0.01, 1 + (enhancement.Recharge ?? 0) + recharge), limits.recharge_cap);
          const cycle = power.activation_time + power.recharge_time / speed;
          effects(power, enhancement, (duration) => (mode === "perma" ? 1 : Math.min(1, duration / cycle)));
        }
      }
      const next = Math.min(sum("Recharge"), limits.recharge_cap - 1);
      if (Math.abs(next - recharge) < 1e-6) {
        break;
      }
      recharge = next;
    }
  }

  const defense: Record<string, number> = {};
  for (const type of [...DAMAGE_TYPES, ...POSITIONS]) {
    defense[type] = sum(`Defense (${type})`) + sum("Defense (All)");
  }
  const resistanceCap = limits?.resistance_cap ?? 0.75;
  const resistance: Record<string, number> = {};
  const resistanceUncapped: Record<string, number> = {};
  for (const type of DAMAGE_TYPES) {
    resistanceUncapped[type] = sum(`Resistance (${type})`);
    resistance[type] = Math.min(resistanceUncapped[type], resistanceCap);
  }

  const baseHP = limits?.hit_points ?? 0;
  const hpCap = limits?.hp_cap ?? baseHP;
  const maxHP = Math.min(baseHP + sum("Max HP"), hpCap);
  const absorbCap = limits?.absorb_cap ?? baseHP;
  const absorb = Math.min(sum("Absorb"), absorbCap);
  const regenerationBase = limits?.regeneration_base ?? 0.25;
  const regeneration = Math.min(sum("Regeneration"), (limits?.regeneration_cap ?? Infinity) / regenerationBase - 1);
  const maxEndurance = (limits?.max_endurance ?? 100) + sum("Max endurance");
  const recoveryBase = limits?.recovery_base ?? 1;
  const recovery = Math.min(sum("Recovery"), (limits?.recovery_cap ?? Infinity) / recoveryBase - 1);
  const discount = sum("Endurance discount");
  const enduranceUse = buildPowers(hero)
    .filter((power) => power.type === PowerType.Toggle && hero.isOn(power) && power.activate_period > 0)
    .reduce((total, power) => {
      const enhancement = enhancementTotals(hero.rules, power, hero.slotsFor(power), hero.alphaBoosts);
      return (
        total + power.endurance_cost / power.activate_period / (1 + (enhancement.EnduranceDiscount ?? 0) + discount)
      );
    }, 0);

  return {
    defense,
    resistance,
    resistanceUncapped,
    resistanceCap,
    defenseDebuffResistance: Math.min(sum("Defense debuff resistance"), 1),
    damage: Math.min(sum("Damage"), (limits?.damage_cap ?? Infinity) - 1),
    toHit: sum("To Hit"),
    accuracy: sum("Accuracy"),
    recharge: Math.min(sum("Recharge"), (limits?.recharge_cap ?? Infinity) - 1),
    maxHP,
    hpCap,
    absorb,
    absorbCap,
    regeneration,
    // Regeneration and recovery are shares of the maximum restored per minute at the base rate.
    hpPerSecond: (maxHP * regenerationBase * (1 + regeneration)) / 60,
    maxEndurance,
    recovery,
    endurancePerSecond: (maxEndurance * recoveryBase * (1 + recovery)) / 60,
    enduranceUse,
    enduranceDiscount: discount,
    target,
    levelShift: hero.levelShift(target.incarnateContent),
    sources,
  };
}

// A change to the build's defenses or resistances, with equal changes folded together:
// Gladiator's Armor's +3% to every defense is one change to "All", not eleven.
export interface TypedChange {
  stat: "Defense" | "Resistance";
  kinds: Array<string>;
  delta: number;
}

export function typedChanges(before: Totals, after: Totals): Array<TypedChange> {
  const groups: Array<[TypedChange["stat"], Array<string>, (totals: Totals) => Record<string, number>]> = [
    ["Defense", [...POSITIONS, ...DAMAGE_TYPES], (totals) => totals.defense],
    ["Resistance", DAMAGE_TYPES, (totals) => totals.resistance],
  ];
  return groups.flatMap(([stat, kinds, values]) => {
    const byDelta = new Map<string, TypedChange>();
    for (const kind of kinds) {
      const delta = (values(after)[kind] ?? 0) - (values(before)[kind] ?? 0);
      if (Math.abs(delta) < 1e-6) {
        continue;
      }
      const key = delta.toFixed(5);
      const change = byDelta.get(key) ?? { stat, kinds: [], delta };
      change.kinds.push(kind);
      byDelta.set(key, change);
    }
    return [...byDelta.values()].sort((a, b) => b.delta - a.delta);
  });
}

// The build's buffs that apply to every power, for its numbers' Total column.
export function globalBuffs(totals: Totals): GlobalBuffs {
  return {
    damage: totals.damage,
    accuracy: totals.accuracy,
    recharge: totals.recharge,
    enduranceDiscount: totals.enduranceDiscount,
    toHit: totals.toHit,
    targetLevel: totals.target.level,
    levelShift: totals.levelShift,
    foes: totals.target.foes,
  };
}
