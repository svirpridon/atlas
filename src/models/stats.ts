import { Archetype, Power, Ruleset, StrengthFlag, boostTypeFlags, diversify, hasFlag } from "../rules";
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
}

// Total strength per boost type from the slotted enhancements, after enhancement
// diversification, counting only types the power accepts.
export function enhancementTotals(rules: Ruleset, power: Power, slots: Array<Slot>): Record<string, number> {
  const raw: Record<string, number> = {};
  for (const slot of slots) {
    const strengths = slot.enhancement?.strengths(rules.strengthTables, slot.level + slot.boost) ?? {};
    for (const [type, value] of Object.entries(strengths)) {
      const flag = boostTypeFlags[type];
      if (flag !== undefined && hasFlag(power.boosts_allowed, flag)) {
        raw[type] = (raw[type] ?? 0) + value;
      }
    }
  }
  const totals: Record<string, number> = {};
  for (const [type, value] of Object.entries(raw)) {
    totals[type] = diversify(value, rules.diversification[type] ?? rules.diversification.default);
  }
  return totals;
}

const number =
  (digits: number, unit = "") =>
  (value: number) =>
    `${value.toFixed(digits)}${unit}`;
const percent = (value: number) => `${Math.round(value * 100)}%`;

// Boost types shown as rows of their own; everything else is listed as a bonus.
const shownTypes = new Set(["Damage", "EnduranceDiscount", "Recharge", "Accuracy", "Range"]);

export const boostTypeNames: Record<string, string> = {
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

const DAMAGE_KINDS = ["Smashing", "Lethal", "Fire", "Cold", "Energy", "Negative", "Toxic", "Psionic"];
const POSITION_KINDS = ["Melee", "Ranged", "AoE"];

// Which damage types or positions an effect covers, briefly: "All", or damage types by their
// first letters ("S/L/T") and positions by name.
function describeKinds(kinds: Array<string>): string {
  const all = kinds.includes("Melee") ? [...POSITION_KINDS, ...DAMAGE_KINDS] : DAMAGE_KINDS;
  if (all.every((kind) => kinds.includes(kind))) {
    return "All";
  }
  return kinds.map((kind) => (DAMAGE_KINDS.includes(kind) ? kind[0] : kind)).join("/");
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

// Global buffs from the rest of the build, as fractions over the base.
export interface GlobalBuffs {
  damage: number;
  accuracy: number;
  recharge: number;
  enduranceDiscount: number;
}

const NO_BUFFS: GlobalBuffs = { damage: 0, accuracy: 0, recharge: 0, enduranceDiscount: 0 };

export function powerStats(
  rules: Ruleset,
  archetype: Archetype,
  power: Power,
  slots: Array<Slot>,
  global: GlobalBuffs = NO_BUFFS,
): Array<Stat> {
  const e = enhancementTotals(rules, power, slots);
  const stats: Array<Omit<Stat, "total"> & { total?: number }> = [];
  // The archetype's caps on the whole multiplier (7 is +600% damage).
  const damageCap = archetype.limits.damage_cap;
  const rechargeCap = archetype.limits.recharge_cap;

  // Primary: accuracy, damage by type, total damage, then other enhanced effects.
  if (hasFlag(power.boosts_allowed, boostTypeFlags.Accuracy)) {
    const base = power.accuracy;
    stats.push({
      kind: "primary",
      label: "Accuracy",
      base,
      enhanced: base * (1 + (e.Accuracy ?? 0)),
      total: base * (1 + (e.Accuracy ?? 0) + global.accuracy),
      format: percent,
    });
  }
  const damage = power.damage.map(([type, table, scale, enhanceable]) => {
    const base = -(archetype.tables[table] ?? 0) * scale;
    const enhanced = enhanceable ? base * (1 + (e.Damage ?? 0)) : base;
    const total = enhanceable ? base * Math.min(1 + (e.Damage ?? 0) + global.damage, damageCap) : base;
    return { type, base, enhanced, total };
  });
  const byType = new Map<string, { base: number; enhanced: number; total: number }>();
  for (const { type, base, enhanced, total } of damage) {
    const sum = byType.get(type) ?? { base: 0, enhanced: 0, total: 0 };
    byType.set(type, { base: sum.base + base, enhanced: sum.enhanced + enhanced, total: sum.total + total });
  }
  for (const [type, { base, enhanced, total }] of byType) {
    stats.push({ kind: "primary", label: `${type} damage`, base, enhanced, total, format: number(2) });
  }
  if (byType.size > 1) {
    const base = damage.reduce((acc, d) => acc + d.base, 0);
    const enhanced = damage.reduce((acc, d) => acc + d.enhanced, 0);
    const total = damage.reduce((acc, d) => acc + d.total, 0);
    stats.push({ kind: "primary", label: "Total damage", base, enhanced, total, format: number(2), divider: true });
  }
  // What the power does for the character itself (Stamina's recovery, a shield's resistance),
  // base and slotted, alike effects in one row: "Resistance (Smashing, Lethal, Toxic)".
  const effects = new Map<string, { label: string; kinds: Array<string>; base: number; enhanced: number }>();
  const effectTypes = new Set<string>();
  for (const [stat, table, scale, type] of power.self) {
    const base = (archetype.tables[table] ?? 0) * scale;
    const flag = type ? boostTypeFlags[type] : undefined;
    const boost = flag !== undefined && hasFlag(power.boosts_allowed, flag) ? (e[type] ?? 0) : 0;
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
