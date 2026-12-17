import {
  acceptsBoost,
  Archetype,
  AreaPower,
  ConePower,
  diversify,
  foeCount,
  hasFlag,
  Power,
  PowerType,
  Ruleset,
  StrengthFlag,
} from "../rules";
import { Slot } from "./index.ts";

// Base and enhanced numbers for a power, assuming a level 50 character.

export interface Stat {
  // Primary: what the power does (damage, accuracy, mez, ...). Secondary: what it costs.
  kind: "primary" | "secondary";
  label: string;
  base: number;
  enhanced: number;
  // With global buffs too (set bonuses, Fury, Hasten): they add to the power's enhancement
  // before it multiplies the base, as in the game.
  total: number;
  format: (value: number) => string;
  // Drawn with a rule above it, setting it apart (total damage, activation time).
  divider?: boolean;
  // Damage procs whose average the row counts: each one's chance per use and damage when it goes off.
  procs?: Array<ProcShare>;
  // Rows of damage: one type's, or all of them together.
  damage?: "type" | "total";
  // What the row is made of, one part a line, for hovering over it.
  note?: string;
}

export interface ProcShare {
  name: string;
  chance: number;
  damage: number;
}

// Each Enhancement Booster adds 5% of the piece's own strength: +5 is 1.25 times it (a level 50
// IO's 42.4% damage becomes 53%). Specials' +3 works the same way.
export function boostMultiplier(boosts: number): number {
  return 1 + 0.05 * boosts;
}

// Strength per boost type from the slotted enhancements, before enhancement
// diversification, counting only types the power accepts.
function rawEnhancement(power: Power, slots: Array<Slot>, rules: Ruleset): Record<string, number> {
  const raw: Record<string, number> = {};
  for (const slot of slots) {
    const strengths = slot.enhancement?.strengths(rules.strengthTables, slot.level) ?? {};
    for (const [type, value] of Object.entries(strengths)) {
      if (acceptsBoost(power, type)) {
        raw[type] = (raw[type] ?? 0) + value * boostMultiplier(slot.boost);
      }
    }
  }
  return raw;
}

function tiersFor(rules: Ruleset, type: string): Array<[number, number]> {
  return rules.diversification[type] ?? rules.diversification.default;
}

// What the character's Alpha incarnate adds to every power that takes each type, as if slotted
// there: [type, part diversification applies to, part it doesn't] (see Hero.alphaBoosts).
export type AlphaBoosts = Array<[string, number, number]>;

// Total strength per boost type from the slotted enhancements and the Alpha, after
// enhancement diversification, counting only types the power accepts. The Alpha's capped
// part joins the slotted strength before diversification; the rest is added after it.
export function enhancementTotals(
  rules: Ruleset,
  power: Power,
  slots: Array<Slot>,
  alpha: AlphaBoosts = [],
): Record<string, number> {
  const raw = rawEnhancement(power, slots, rules);
  const free: Record<string, number> = {};
  for (const [type, capped, uncapped] of alpha) {
    if (acceptsBoost(power, type)) {
      raw[type] = (raw[type] ?? 0) + capped;
      free[type] = (free[type] ?? 0) + uncapped;
    }
  }
  const totals: Record<string, number> = {};
  for (const [type, value] of Object.entries(raw)) {
    totals[type] = diversify(value, tiersFor(rules, type)) + (free[type] ?? 0);
  }
  return totals;
}

// How far a boost type is slotted against enhancement diversification:
// - "room": under the first tier, where every bit counts in full;
// - "good": in the tiers, close to the most worth slotting (about 95% for most types);
// - "over": past the last tier's start, where only 15% of the extra counts.
export type DiversificationStatus = "room" | "good" | "over";

export interface EnhancementLevel {
  type: string;
  label: string;
  raw: number;
  effective: number;
  // Where diversification starts and where it bites hardest (raw strengths).
  softCap: number;
  hardCap: number;
  // The effective strength at the hard cap: what "enough" looks like.
  target: number;
  status: DiversificationStatus;
}

// Slotted strength is a sum of rounded table values; leave room for that.
const CAP_SLACK = 0.005;

export function enhancementLevels(rules: Ruleset, power: Power, slots: Array<Slot>): Array<EnhancementLevel> {
  return Object.entries(rawEnhancement(power, slots, rules))
    .filter(([, raw]) => raw > 0)
    .map(([type, raw]) => {
      const tiers = tiersFor(rules, type);
      const softCap = tiers[0]?.[0] ?? Infinity;
      const hardCap = tiers.at(-1)?.[0] ?? Infinity;
      const status: DiversificationStatus =
        raw > hardCap + CAP_SLACK ? "over" : raw >= softCap - CAP_SLACK ? "good" : "room";
      return {
        type,
        label: boostTypeNames[type] ?? type,
        raw,
        effective: diversify(raw, tiers),
        softCap,
        hardCap,
        target: diversify(hardCap, tiers),
        status,
      };
    })
    .sort((a, b) => a.label.localeCompare(b.label));
}

const number =
  (digits: number, unit = "") =>
  (value: number) =>
    `${value.toFixed(digits)}${unit}`;
const percent = (value: number) => `${Math.round(value * 100)}%`;

// Boost types shown as rows of their own; everything else is listed as a bonus.
const shownTypes = new Set(["Damage", "EnduranceDiscount", "Recharge", "Accuracy", "Range"]);

const boostTypeNames: Record<string, string> = {
  Accuracy: "Accuracy",
  Buff_Defense: "Defense",
  Buff_ToHit: "To Hit buff",
  Confuse: "Confuse",
  Damage: "Damage",
  Debuff_Defense: "Defense debuff",
  Debuff_ToHit: "To Hit debuff",
  EnduranceDiscount: "Endurance reduction",
  Endurance_Drain: "Endurance modification",
  Fear: "Fear",
  Heal: "Healing",
  Hold: "Hold",
  Immobilize: "Immobilize",
  Interrupt: "Interrupt",
  Jump: "Jump speed",
  Knockback: "Knockback",
  Range: "Range",
  Recharge: "Recharge",
  Recovery: "Endurance modification",
  Res_Damage: "Resistance",
  Sleep: "Sleep",
  Slow: "Slow",
  SpeedFlying: "Fly speed",
  SpeedRunning: "Run speed",
  Stun: "Stun",
  Taunt: "Taunt",
};

const BONUS_LABELS: Record<string, string> = {
  Accuracy: "Accuracy bonus",
  Damage: "Damage bonus",
  Recharge: "Recharge bonus",
};

export const DAMAGE_TYPES = ["Smashing", "Lethal", "Fire", "Cold", "Energy", "Negative", "Toxic", "Psionic"];
export const POSITIONS = ["Melee", "Ranged", "AoE"];

// Which damage types or positions an effect covers, briefly: "All", or damage types by their
// first letters ("S/L/T") and positions by name.
export function describeKinds(kinds: Array<string>): string {
  const all = kinds.includes("Melee") ? [...POSITIONS, ...DAMAGE_TYPES] : DAMAGE_TYPES;
  if (all.every((kind) => kinds.includes(kind))) {
    return "All";
  }
  return kinds.map((kind) => (DAMAGE_TYPES.includes(kind) ? kind[0] : kind)).join("/");
}

function effectFormat(label: string): (value: number) => string {
  if (/^(Max HP|Absorb|Max endurance)$/.test(label)) {
    return (value) => value.toFixed(0);
  }
  if (/protection$/.test(label)) {
    return (value) => `Mag ${Math.abs(value).toFixed(1)}`;
  }
  return (value) => `${value >= 0 ? "+" : ""}${(value * 100).toFixed(1)}%`;
}

// Global buffs from the rest of the build, as fractions over the base, and the foes attacks
// are rated against: levels above the character, and the character's level shift.
export interface GlobalBuffs {
  damage: number;
  accuracy: number;
  recharge: number;
  enduranceDiscount: number;
  toHit: number;
  targetLevel: number;
  levelShift: number;
  // Foes around the character, for what comes per foe.
  foes: number;
}

const NO_BUFFS: GlobalBuffs = {
  damage: 0,
  accuracy: 0,
  recharge: 0,
  enduranceDiscount: 0,
  toHit: 0,
  targetLevel: 0,
  levelShift: 0,
  foes: 1,
};

// A player's base chance to hit by how many levels the foe is above them (the purple
// patch): 75% even, down to 39% at +4; up to 95% against foes four levels below.
const BASE_TO_HIT: Record<number, number> = {
  [-4]: 0.95,
  [-3]: 0.9,
  [-2]: 0.85,
  [-1]: 0.8,
  0: 0.75,
  1: 0.65,
  2: 0.56,
  3: 0.48,
  4: 0.39,
  5: 0.3,
  6: 0.2,
  7: 0.08,
};

const clampHit = (value: number) => Math.min(0.95, Math.max(0.05, value));

// The chance to hit a foe `levels` above the character: base to-hit for the level gap plus
// To Hit buffs (between 5% and 95%), times the power's accuracy, between 5% and 95% again.
export function hitChance(levels: number, toHit: number, accuracy: number): number {
  const base = BASE_TO_HIT[Math.min(7, Math.max(-4, Math.round(levels)))];
  return clampHit(clampHit(base + toHit) * accuracy);
}

// A power's chance to hit the target foe with everything counted: its slotting and the
// Alpha, the build's global accuracy and To Hit buffs, and level shifts. Null for powers
// that don't roll to hit.
export function powerHitChance(
  rules: Ruleset,
  power: Power,
  slots: Array<Slot>,
  buffs: Partial<GlobalBuffs>,
  alpha: AlphaBoosts = [],
): number | null {
  if (!power.hit_check) {
    return null;
  }
  const global: GlobalBuffs = { ...NO_BUFFS, ...buffs };
  const accuracy = enhancementTotals(rules, power, slots, alpha).Accuracy ?? 0;
  return hitChance(
    global.targetLevel - global.levelShift,
    global.toHit,
    power.accuracy * (1 + accuracy + global.accuracy),
  );
}

// How much an area power spreads a PPM proc's chance thin, whatever it hits: 1 for one target,
// more the bigger the area (Homecoming's formula, radius in feet and arc in degrees).
export function procAreaFactor(power: Power): number {
  const [radius, arc] = power.pseudopet
    ? [power.pseudopet[0], 360]
    : power instanceof AreaPower
      ? [power.radius, 360]
      : power instanceof ConePower
        ? [power.range, (power.arc * 180) / Math.PI]
        : [0, 360];
  if (!radius) {
    return 1;
  }
  return (1 + 0.15 * radius - (0.011 * radius * (360 - arc)) / 30) * 0.75 + 0.25;
}

// Procs in toggles, autos and pseudopets get a chance every this many seconds, whatever the
// power's own period.
const PROC_PERIOD = 10;

// A proc's chance to go off each time it gets one, against each foe hit. Procs per minute
// become a chance per use of a click from its recharge with its own slotting (not global
// recharge) and its activation time. Toggles, autos and pseudopets (Sonic Boom's, Rain of
// Fire's) get a chance every 10 seconds instead, by the pseudopet's area. Between 5% + 1.5%
// per PPM and 90%. Older procs have a flat chance.
export function procChance(power: Power, ppm: number, chance: number, rechargeEnhancement: number): number {
  if (!ppm) {
    return chance;
  }
  const click = power.type === PowerType.Click && !power.pseudopet;
  const seconds = click ? power.recharge_time / (1 + rechargeEnhancement) + power.activation_time : PROC_PERIOD;
  const raw = (ppm * seconds) / (60 * procAreaFactor(power));
  return Math.min(0.9, Math.max(0.05 + 0.015 * ppm, raw));
}

// How many chances a proc gets each time the power is used: once for a click, once at the
// start and every 10 seconds after for a pseudopet, and for a toggle or auto power's pulse,
// the share of 10 seconds it lasts.
export function procChances(power: Power): number {
  if (power.pseudopet) {
    return 1 + Math.floor(power.pseudopet[1] / PROC_PERIOD);
  }
  if (power.type !== PowerType.Click) {
    return Math.min(1, (power.activate_period || PROC_PERIOD) / PROC_PERIOD);
  }
  return 1;
}

// "vs +4", or with level shifts "vs +4 (+1 shift)".
export function targetLabel(targetLevel: number, levelShift: number): string {
  return `vs +${targetLevel}${levelShift ? ` (+${levelShift} shift)` : ""}`;
}

export function powerStats(
  rules: Ruleset,
  archetype: Archetype,
  power: Power,
  slots: Array<Slot>,
  buffs: Partial<GlobalBuffs> = {},
  alpha: AlphaBoosts = [],
): Array<Stat> {
  const global: GlobalBuffs = { ...NO_BUFFS, ...buffs };
  const e = enhancementTotals(rules, power, slots, alpha);
  const stats: Array<Omit<Stat, "total"> & { total?: number }> = [];
  // The archetype's caps on the whole multiplier (7 is +600% damage).
  const damageCap = archetype.limits.damage_cap;
  const rechargeCap = archetype.limits.recharge_cap;

  // Primary: accuracy, damage by type, total damage, then other enhanced effects.
  // Accuracy shown as what it does: the chance to hit the target foe. Base and slotted leave
  // out the build's To Hit buffs; total has them, with global accuracy.
  if (acceptsBoost(power, "Accuracy")) {
    const levels = global.targetLevel - global.levelShift;
    const accuracy = power.accuracy;
    stats.push({
      kind: "primary",
      label: `Hit chance ${targetLabel(global.targetLevel, global.levelShift)}`,
      base: hitChance(levels, 0, accuracy),
      enhanced: hitChance(levels, 0, accuracy * (1 + (e.Accuracy ?? 0))),
      total: hitChance(levels, global.toHit, accuracy * (1 + (e.Accuracy ?? 0) + global.accuracy)),
      format: percent,
    });
  }
  const damage = power.damage.map(([type, table, scale, enhanceable]) => {
    const base = -(archetype.tables[table] ?? 0) * scale;
    const enhanced = enhanceable ? base * (1 + (e.Damage ?? 0)) : base;
    const total = enhanceable ? base * Math.min(1 + (e.Damage ?? 0) + global.damage, damageCap) : base;
    return { type, base, enhanced, total };
  });
  // Damage procs, on average: their damage times their chance per hit. Not there unslotted,
  // and neither enhancement nor buffs make it bigger.
  const procs = slots.flatMap((slot) =>
    (slot.enhancement?.procs ?? []).map(([type, table, scale, ppm, chance]) => ({
      name: slot.enhancement!.display_name.split(":")[0],
      type,
      chance: procChance(power, ppm, chance, e.Recharge ?? 0),
      damage: -(archetype.tables[table] ?? 0) * scale * procChances(power),
    })),
  );
  for (const { type, chance, damage: each } of procs) {
    damage.push({ type, base: 0, enhanced: chance * each, total: chance * each });
  }
  const byType = new Map<string, { base: number; enhanced: number; total: number }>();
  for (const { type, base, enhanced, total } of damage) {
    const sum = byType.get(type) ?? { base: 0, enhanced: 0, total: 0 };
    byType.set(type, { base: sum.base + base, enhanced: sum.enhanced + enhanced, total: sum.total + total });
  }
  const shares = (of: typeof procs) =>
    of.length ? of.map(({ name, chance, damage }) => ({ name, chance, damage })) : undefined;
  for (const [type, { base, enhanced, total }] of byType) {
    const own = shares(procs.filter((proc) => proc.type === type));
    stats.push({
      kind: "primary",
      label: `${type} damage`,
      base,
      enhanced,
      total,
      format: number(2),
      procs: own,
      damage: "type",
    });
  }
  if (byType.size > 1 || procs.length) {
    const base = damage.reduce((acc, d) => acc + d.base, 0);
    const enhanced = damage.reduce((acc, d) => acc + d.enhanced, 0);
    const total = damage.reduce((acc, d) => acc + d.total, 0);
    stats.push({
      kind: "primary",
      label: "Total damage",
      base,
      enhanced,
      total,
      format: number(2),
      divider: true,
      procs: shares(procs),
      damage: "total",
    });
  }
  // What the power does for the character itself (Stamina's recovery, a shield's resistance),
  // base and slotted, alike effects in one row: "Resistance (Smashing, Lethal, Toxic)".
  const effects = new Map<string, { label: string; kinds: Array<string>; base: number; enhanced: number }>();
  const effectTypes = new Set<string>();
  // A stat can come in parts (Consume Psyche's regeneration, then more per foe): add them.
  const parts = new Map<string, { stat: string; type: string; base: number }>();
  for (const effect of power.self) {
    const [stat, table, scale, type] = effect;
    const key = `${stat}|${type}`;
    const base = (parts.get(key)?.base ?? 0) + (archetype.tables[table] ?? 0) * scale * foeCount(effect, global.foes);
    parts.set(key, { stat, type, base });
  }
  for (const { stat, type, base } of parts.values()) {
    const boost = acceptsBoost(power, type) ? (e[type] ?? 0) : 0;
    effectTypes.add(type);
    const [, family, kind] = stat.match(/^(.*?) \((.*)\)$/) ?? [stat, stat, ""];
    // Speeds are one stat in the totals; here, which speed. Buffs to stats the power has
    // rows for (Hasten's recharge) say they're bonuses.
    const label = family === "Movement speed" ? (boostTypeNames[type] ?? family) : (BONUS_LABELS[family] ?? family);
    const key = `${label}|${base}|${boost}`;
    const effect = effects.get(key) ?? { label, kinds: [], base, enhanced: base * (1 + boost) };
    effects.set(key, { ...effect, kinds: kind ? [...effect.kinds, kind] : effect.kinds });
  }
  for (const { label, kinds, base, enhanced } of effects.values()) {
    stats.push({
      kind: "primary",
      label: kinds.length ? `${label} (${describeKinds(kinds)})` : label,
      base,
      enhanced,
      format: effectFormat(label),
    });
  }
  // Other enhancement types have no base number in atlas yet: show the bonus alone.
  for (const [type, value] of Object.entries(e)) {
    if (!shownTypes.has(type) && !effectTypes.has(type) && value > 0) {
      stats.push({
        kind: "primary",
        label: boostTypeNames[type] ?? type,
        base: 0,
        enhanced: value,
        format: (v) => `+${percent(v)}`,
      });
    }
  }

  // Secondary: recharge, endurance, range, then activation.
  if (power.recharge_time > 0) {
    const base = power.recharge_time;
    stats.push({
      kind: "secondary",
      label: "Recharge",
      base,
      enhanced: base / (1 + (e.Recharge ?? 0)),
      total: base / Math.min(1 + (e.Recharge ?? 0) + global.recharge, rechargeCap),
      format: number(2, "s"),
    });
  }
  if (power.endurance_cost > 0) {
    const base = power.endurance_cost;
    stats.push({
      kind: "secondary",
      label: "Endurance",
      base,
      enhanced: base / (1 + (e.EnduranceDiscount ?? 0)),
      total: base / (1 + (e.EnduranceDiscount ?? 0) + global.enduranceDiscount),
      format: number(2),
    });
  }
  if (power.range > 0) {
    const base = power.range;
    const boosted = !hasFlag(power.strengths_disallowed, StrengthFlag.Range);
    const enhanced = boosted ? base * (1 + (e.Range ?? 0)) : base;
    stats.push({ kind: "secondary", label: "Range", base, enhanced, format: number(0, " ft") });
  }
  if (power.activation_time > 0) {
    const base = power.activation_time;
    stats.push({
      kind: "secondary",
      label: "Activation",
      base,
      enhanced: base,
      format: number(2, "s"),
      divider: true,
    });
  }
  // Anything global buffs don't change totals the same as slotted.
  return stats.map((stat) => ({ ...stat, total: stat.total ?? stat.enhanced }));
}
