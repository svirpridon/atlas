import { readFileSync } from "fs";

import { INHERENTS, Build, BuildSlot, enhancementId } from "../avro/index.ts";
import { EMPTY_PICK, symbolOf } from "../avro/power.ts";
import { ruleset } from "../data/index.ts";
import type { Power, PowerSet } from "../rules";

// Reads a Mids Reborn build (.mbd) as a build of ours, for checking the builder against real
// builds. Null for archetypes we don't have.
export function readMidsBuild(file: string): Build | null {
  const data = JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
  const archetype = ruleset.archetypes.get(
    String(data.Class)
      .replace(/^Class_/, "")
      .toLowerCase(),
  );
  if (!archetype) {
    return null;
  }
  // Mids names powers "Category.Set.Power", with epic sets by their internal name.
  const sets = [...archetype.powersets.values()];
  const chosen = new Set<string>((data.PowerSets ?? []).filter(Boolean).map((name: string) => name.toLowerCase()));
  const named = (set: PowerSet) => chosen.has(set.full_name.toLowerCase()) || chosen.has(`${set.tag}`.toLowerCase());
  const powersets = sets.filter(named);
  // Some sets Mids names its own way ("Epic.Psionic_Mastery_ScrapStalk" for the game's
  // "Epic.Melee_Psionic_Mastery"): match those to the archetype's set of the same category that
  // has every power the build takes from them.
  const entries: Array<string> = (data.PowerEntries ?? []).map((entry: { PowerName?: string }) =>
    String(entry?.PowerName ?? "").toLowerCase(),
  );
  const aliases = new Map<PowerSet, string>();
  for (const name of chosen) {
    if (sets.some((set) => named(set) && (set.full_name.toLowerCase() === name || set.tag.toLowerCase() === name))) {
      continue;
    }
    const taken = entries.filter((entry) => entry.startsWith(`${name}.`)).map((entry) => entry.split(".").at(-1)!);
    const match = sets.find(
      (set) =>
        !powersets.includes(set) &&
        set.tag.toLowerCase().split(".")[0] === name.split(".")[0] &&
        taken.length > 0 &&
        taken.every((short) => set._powers.some((power) => power.name.toLowerCase() === short)),
    );
    if (match) {
      powersets.push(match);
      aliases.set(match, name);
    }
  }
  const powers = new Map<string, Power>();
  for (const set of powersets) {
    for (const power of set._powers) {
      powers.set(power.full_name.toLowerCase(), power);
      powers.set(`${set.tag}.${power.name}`.toLowerCase(), power);
      if (aliases.has(set)) {
        powers.set(`${aliases.get(set)}.${power.name}`.toLowerCase(), power);
      }
    }
  }
  const byDisplay = new Map(
    [...ruleset.boosts.values()].map((boost) => [boost.display_name.toLowerCase(), boost.name]),
  );
  const picks: Array<{ power: string; level: number }> = [];
  const slots: Array<BuildSlot> = [];
  for (const entry of data.PowerEntries ?? []) {
    const name = String(entry?.PowerName ?? "");
    const short = name.split(".").at(-1)!;
    const inherent = name.startsWith("Inherent.") && INHERENTS.includes(short);
    const power = inherent ? undefined : powers.get(name.toLowerCase());
    if (!inherent && (!power || power.auto_issue)) {
      continue;
    }
    const symbol = inherent ? short : symbolOf(power!);
    if (power) {
      picks.push({ power: symbol, level: entry.Level ?? 0 });
    }
    for (const { Enhancement: piece } of entry.SlotEntries ?? []) {
      const enhancement = piece?.Uid
        ? String(piece.Uid).toLowerCase()
        : byDisplay.get(String(piece?.Enhancement ?? "").toLowerCase());
      if (enhancement && ruleset.boosts.has(enhancement)) {
        slots.push({
          power: symbol,
          enhancement: enhancementId(enhancement),
          boosted: piece.RelativeLevel !== undefined && piece.RelativeLevel !== "Even",
        });
      }
    }
  }
  // Each pick at its level: the first free pick at that level, as the game does.
  const placed: Array<string> = ruleset.power_levels.map(() => EMPTY_PICK);
  for (const pick of picks.sort((a, b) => a.level - b.level)) {
    const i = ruleset.power_levels.findIndex((level, j) => level === pick.level && placed[j] === EMPTY_PICK);
    if (i >= 0) {
      placed[i] = pick.power;
    }
  }
  return {
    name: String(data.Name ?? ""),
    archetype: archetype.name,
    powersets: powersets.map((set) => set.name),
    powers: placed,
    slots,
  };
}
