import { enhancementId, enhancementName } from "../avro/index.ts";
import { symbolOf } from "../avro/power.ts";
import { Enhancement, Power, Ruleset, craftedName, hasFlag } from "../rules";
import { checkSlotRequires } from "../rules/requires.ts";
import type { AvroSlot, Hero, Slot } from "./index.ts";
import { MAX_SLOTS } from "./validation.ts";

// Changing one power's slotting at a time: the editing window, comparing slottings, and
// copying and pasting enhancements between powers all work on a power's slots as stored in
// the build (AvroSlot), and put them back into the build's list of slots.

// Whether a power takes an enhancement: a set piece if it takes the set's category, a basic
// IO if it accepts what the IO enhances, a special (Hamidon, Hydra, ...) if it accepts any
// of its types (their flags are < 2^31, so & is safe).
export function fits(rules: Ruleset, power: Power, enhancement: Enhancement): boolean {
  const set = rules.setOf.get(enhancement.name);
  if (set) {
    return hasFlag(power.allowed_boostset_cats, set.category);
  }
  if (enhancement.isBasicIO) {
    return hasFlag(power.boosts_allowed, enhancement.boosts_allowed);
  }
  return (enhancement.boosts_allowed & power.boosts_allowed) !== 0;
}

// The version of a set piece a power has slotted, crafted or attuned (they're the same piece),
// if it has one.
export function slottedVersion(slots: Array<Slot>, piece: Enhancement): Enhancement | undefined {
  const name = craftedName(piece.name);
  return (
    slots.find((slot) => slot.enhancement && craftedName(slot.enhancement.name) === name)?.enhancement ?? undefined
  );
}

export function slotEnhancement(rules: Ruleset, slot: AvroSlot): Enhancement | undefined {
  return rules.boosts.get(enhancementName(slot.enhancement));
}

// The build's slots with one power's replaced by `next`. Slots the power keeps stay where
// they were in the list and new ones go at the end, so which slots are past the character's
// limit (the last ones placed) doesn't shift because a power was edited.
export function withPowerSlots(all: Array<AvroSlot>, power: Power, next: Array<AvroSlot>): Array<AvroSlot> {
  const symbol = symbolOf(power);
  const left = [...next];
  const kept = all.flatMap((slot) => {
    if (slot.power !== symbol) {
      return [slot];
    }
    const match = left.findIndex((other) => other.enhancement === slot.enhancement);
    if (match < 0) {
      return [];
    }
    const [{ boosted }] = left.splice(match, 1);
    return [{ ...slot, boosted }];
  });
  return [...kept, ...left.map((slot) => ({ ...slot, power: symbol }))];
}

// One power's slots in the build's list.
export function powerSlots(all: Array<AvroSlot>, power: Power): Array<AvroSlot> {
  const symbol = symbolOf(power);
  return all.filter((slot) => slot.power === symbol);
}

// The ways a power's slotting is changed. Each takes the power's slots and gives them back
// changed (or the same array when nothing changes).
export function addPiece(
  rules: Ruleset,
  power: Power,
  slots: Array<AvroSlot>,
  enhancement: Enhancement,
  // Only where it's allowed: the power takes it, and a set piece isn't already there. The
  // editing window offers only what's allowed, so it needn't check; copies to other powers do.
  strict = false,
): Array<AvroSlot> {
  const id = enhancementId(enhancement.name);
  if (slots.length >= MAX_SLOTS) {
    return slots;
  }
  if (strict) {
    const isPiece = rules.setOf.has(enhancement.name);
    if (!fits(rules, power, enhancement) || (isPiece && slots.some((slot) => slot.enhancement === id))) {
      return slots;
    }
  }
  return [...slots, { power: symbolOf(power), enhancement: id, boosted: false }];
}

// Takes out one of an enhancement, preferring one boosted (or not) as asked.
export function removePiece(slots: Array<AvroSlot>, enhancement: Enhancement, boosted?: boolean): Array<AvroSlot> {
  const id = enhancementId(enhancement.name);
  const matches = slots.flatMap((slot, i) => (slot.enhancement === id ? [i] : []));
  const preferred = matches.filter((i) => boosted === undefined || slots[i].boosted === boosted);
  const index = preferred.at(-1) ?? matches.at(-1);
  return index === undefined ? slots : slots.toSpliced(index, 1);
}

// Boosts (or unboosts) one of an enhancement that isn't already.
export function boostPiece(slots: Array<AvroSlot>, enhancement: Enhancement, boosted: boolean): Array<AvroSlot> {
  const id = enhancementId(enhancement.name);
  const index = slots.findIndex((slot) => slot.enhancement === id && slot.boosted !== boosted);
  return index < 0 ? slots : slots.with(index, { ...slots[index], boosted });
}

// A whole slotting (a quickslot suggestion) in place of the power's own, keeping only what
// the power takes when `strict`.
export function replacePieces(
  rules: Ruleset,
  power: Power,
  pieces: Array<Enhancement>,
  strict = false,
): Array<AvroSlot> {
  return pieces.reduce<Array<AvroSlot>>((slots, piece) => addPiece(rules, power, slots, piece, strict), []);
}

// Pasting one power's slots into another: the pieces the power takes, up to a full power.
// Unique pieces are copied too, though the build then has two (and flags the second).
export function pasteSlots(
  rules: Ruleset,
  copied: Array<AvroSlot>,
  power: Power,
): { pasted: Array<AvroSlot>; left: Array<AvroSlot> } {
  const symbol = symbolOf(power);
  const pasted: Array<AvroSlot> = [];
  const left: Array<AvroSlot> = [];
  for (const slot of copied) {
    const enhancement = slotEnhancement(rules, slot);
    if (enhancement && fits(rules, power, enhancement) && pasted.length < MAX_SLOTS) {
      pasted.push({ ...slot, power: symbol });
    } else {
      left.push(slot);
    }
  }
  return { pasted, left };
}

// Takes some of a power's slots out of it (each match only once), as cutting does.
export function withoutSlots(slots: Array<AvroSlot>, taken: Array<AvroSlot>): Array<AvroSlot> {
  const left = [...slots];
  for (const slot of taken) {
    const index = left.findIndex((other) => other.enhancement === slot.enhancement && other.boosted === slot.boosted);
    const fallback = index >= 0 ? index : left.findIndex((other) => other.enhancement === slot.enhancement);
    if (fallback >= 0) {
      left.splice(fallback, 1);
    }
  }
  return left;
}

// Where a unique piece (or one it excludes, like another stealth unique) is already slotted in
// the build outside this power: the power it's in and the piece, or null when it's free.
export function uniqueElsewhere(
  hero: Hero,
  power: Power,
  enhancement: Enhancement,
): { power: Power; piece: Enhancement } | null {
  if (!enhancement.slot_requires) {
    return null;
  }
  const elsewhere = new Map<string, { power: Power; piece: Enhancement }>();
  for (const slot of hero.slots) {
    if (slot.power !== power && slot.enhancement) {
      elsewhere.set(slot.enhancement.name.toLowerCase(), { power: slot.power, piece: slot.enhancement });
    }
  }
  const failures = checkSlotRequires(enhancement.slot_requires, {
    archetype: hero.archetype?.name ?? "",
    level: hero.level,
    slotted: (name) => (elsewhere.has(name) ? 1 : 0),
  });
  for (const failure of failures) {
    if (failure.kind === "unique" && failure.pieces.length > 0) {
      return elsewhere.get(failure.pieces[0]) ?? null;
    }
  }
  return null;
}
