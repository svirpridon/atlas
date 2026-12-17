import avro from "avsc";
import { deflateRaw, inflateRaw } from "pako";

import { archetype } from "./archetype.ts";
import { enhancementSymbols } from "./enhancement.ts";
import { incarnateSymbols } from "./incarnate.ts";
import { powerset } from "./powerset.ts";
import { power, powerSymbol } from "./power.ts";

const slot = avro.Type.forSchema({
  name: "slot",
  type: "record",
  fields: [
    // What power this slot goes in (by name)
    { name: "power", type: power },
    // What enhancement is in this slot: an index into enhancementSymbols
    { name: "enhancement", type: "int" },
  ],
});

// A build as stored. Enhancement levels aren't stored: a piece is at its set's top level or
// the character's level (see Slot). Whether each slot is boosted is a bitmap, one bit per
// slot in order, since almost every slot is either all boosted or not at all.
type Field = avro.schema.RecordType["fields"][number];
const buildFields: Array<Field> = [
  { name: "name", type: "string", default: "" },
  { name: "archetype", type: ["null", archetype as any], default: null },

  // All powersets go here. They will get split out by the useHero code.
  {
    name: "powersets",
    type: { type: "array", items: powerset },
    default: [],
  },

  // All power picks go here. The order in the array is the order taken.
  //
  // This is only selected powers. Auto-granted powers are not stored in
  // the build in order to reduce the build's size.
  { name: "powers", type: { type: "array", items: power }, default: [] },
  // Bit i is set when slots[i] is boosted.
  { name: "boosted", type: "bytes", default: "" },
  // Slots filled go here. Order doesn't matter, slots
  { name: "slots", type: { type: "array", items: slot }, default: [] },
];
// Toggles the other way from their default (on, but off for travel powers and the like): bit
// i is for powers[i], then past the picks, for the inherent powers in INHERENTS order.
const toggledField: Field = { name: "toggled", type: "bytes", default: "" };
// The incarnate powers slotted, at most one per slot: each an index into incarnateSymbols,
// with whether it's turned the other way from its default kept beside it, so the list can
// grow (more slots) without anything else moving.
const incarnate = avro.Type.forSchema({
  name: "incarnate",
  type: "record",
  fields: [
    { name: "power", type: "int" },
    { name: "toggled", type: "boolean", default: false },
  ],
});
const incarnatesField: Field = { name: "incarnates", type: { type: "array", items: incarnate }, default: [] };
const stored = avro.Type.forSchema({
  name: "build",
  type: "record",
  fields: [...buildFields, toggledField, incarnatesField],
});
// Older links, newest first: from before incarnates, and from before toggles were stored.
// Each newer field goes on the end, so an older link runs out of bytes in a newer schema.
const olderSchemas = [
  avro.Type.forSchema({ name: "build", type: "record", fields: [...buildFields, toggledField] }),
  avro.Type.forSchema({ name: "build", type: "record", fields: buildFields }),
];

// The inherent powers' symbols, in the order rules.inherents has them.
export const INHERENTS = ["Stamina", "Health", "Hurdle", "Swift", "Sprint", "Brawl"];

export interface BuildSlot {
  power: string;
  enhancement: number;
  boosted: boolean;
}

export interface Build {
  name: string;
  archetype: null | string;
  powersets: Array<string>;
  powers: Array<string>;
  slots: Array<BuildSlot>;
  // Power symbols of the toggles turned the other way from their default.
  toggled?: Array<string>;
  // Full names of the incarnate powers slotted ("Incarnate.Alpha.Musculature_Core_Paragon").
  incarnates?: Array<string>;
}

function bitmap(bits: Array<boolean>): Buffer {
  const bytes = Buffer.alloc((bits.lastIndexOf(true) + 8) >> 3);
  bits.forEach((bit, i) => {
    if (bit) {
      bytes[i >> 3] |= 1 << (i & 7);
    }
  });
  return bytes;
}

const bit = (bytes: Buffer, i: number) => ((bytes[i >> 3] ?? 0) & (1 << (i & 7))) !== 0;

// A link's hash is one letter for how the build is packed, then the build in URL-safe
// base64: "a" for the Avro bytes as they are, "z" for them raw-deflated, whichever is
// shorter. Small builds don't compress.
export function encodeBuild(build: Build): string {
  const toggled = new Set(build.toggled ?? []);
  const incarnates = build.incarnates ?? [];
  const bytes = stored.toBuffer({
    ...build,
    boosted: bitmap(build.slots.map((slot) => slot.boosted)),
    slots: build.slots.map(({ power, enhancement }) => ({ power, enhancement })),
    toggled: bitmap([...build.powers, ...INHERENTS].map((power) => toggled.has(power))),
    incarnates: incarnates
      .map((name) => ({ power: incarnateId(name), toggled: toggled.has(name) }))
      .filter(({ power }) => power > 0),
  });
  const deflated = Buffer.from(deflateRaw(bytes));
  return deflated.length < bytes.length ? "z" + toBase64Url(deflated) : "a" + toBase64Url(bytes);
}

// A build's link hash ("#" and the packed build), from a build as the builder keeps it:
// powers by their game names are stored as the Avro enum's symbols.
export function buildHash(build: Build): string {
  return (
    "#" +
    encodeBuild({
      ...build,
      powers: build.powers.map(powerSymbol),
      slots: build.slots.map((slot) => ({ ...slot, power: powerSymbol(slot.power) })),
    })
  );
}

// The build in a link's hash (without the "#"), or null if it isn't one.
export function decodeBuild(hash: string): Build | null {
  try {
    const packed = Buffer.from(hash.slice(1).replace(/-/g, "+").replace(/_/g, "/"), "base64");
    const bytes = hash[0] === "z" ? Buffer.from(inflateRaw(packed)) : hash[0] === "a" ? packed : null;
    if (!bytes) {
      return null;
    }
    const decoded = [stored, ...olderSchemas].reduce<any>((found, schema) => {
      if (found) {
        return found;
      }
      try {
        return schema.fromBuffer(bytes);
      } catch {
        return null;
      }
    }, null);
    if (!decoded) {
      return null;
    }
    const { boosted, slots, toggled = Buffer.alloc(0), incarnates = [], ...build } = decoded;
    const chosen: Array<{ name: string; toggled: boolean }> = incarnates
      .map(({ power, toggled }: { power: number; toggled: boolean }) => ({
        name: incarnateSymbols[power] ?? "",
        toggled,
      }))
      .filter(({ name }: { name: string }) => name);
    return {
      ...build,
      slots: slots.map((slot: { power: string; enhancement: number }, i: number) => ({
        ...slot,
        boosted: bit(boosted, i),
      })),
      toggled: [
        ...[...build.powers, ...INHERENTS].filter((_: string, i: number) => bit(toggled, i)),
        ...chosen.filter((each) => each.toggled).map((each) => each.name),
      ],
      incarnates: chosen.map((each) => each.name),
    };
  } catch {
    return null;
  }
}

function toBase64Url(bytes: Buffer): string {
  return bytes.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

// A slot stores its enhancement as an index into enhancementSymbols (0 is empty).
const enhancementIds = new Map<string, number>(enhancementSymbols.map((name, index) => [name, index]));

export function enhancementId(name: string): number {
  return enhancementIds.get(name) ?? 0;
}

export function enhancementName(id: number): string {
  return enhancementSymbols[id] ?? "";
}

const incarnateIds = new Map<string, number>(incarnateSymbols.map((name, index) => [name, index]));

function incarnateId(name: string): number {
  return incarnateIds.get(name) ?? 0;
}
