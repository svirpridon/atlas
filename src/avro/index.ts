import avro from "avsc";
import { deflateRaw, inflateRaw } from "pako";

import { archetype } from "./archetype.ts";
import { enhancementSymbols } from "./enhancement.ts";
import { powerset } from "./powerset.ts";
import { power } from "./power.ts";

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
const stored = avro.Type.forSchema({
  name: "build",
  type: "record",
  fields: [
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
  ],
});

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
}

// A link's hash is one letter for how the build is packed, then the build in URL-safe
// base64: "a" for the Avro bytes as they are, "z" for them raw-deflated, whichever is
// shorter. Small builds don't compress.
export function encodeBuild(build: Build): string {
  const boosted = Buffer.alloc((build.slots.length + 7) >> 3);
  build.slots.forEach((slot, i) => {
    if (slot.boosted) {
      boosted[i >> 3] |= 1 << (i & 7);
    }
  });
  const bytes = stored.toBuffer({
    ...build,
    boosted,
    slots: build.slots.map(({ power, enhancement }) => ({ power, enhancement })),
  });
  const deflated = Buffer.from(deflateRaw(bytes));
  return deflated.length < bytes.length ? "z" + toBase64Url(deflated) : "a" + toBase64Url(bytes);
}

// The build in a link's hash (without the "#"), or null if it isn't one.
export function decodeBuild(hash: string): Build | null {
  try {
    const packed = Buffer.from(hash.slice(1).replace(/-/g, "+").replace(/_/g, "/"), "base64");
    const bytes = hash[0] === "z" ? Buffer.from(inflateRaw(packed)) : hash[0] === "a" ? packed : null;
    if (!bytes) {
      return null;
    }
    const { boosted, slots, ...build } = stored.fromBuffer(bytes);
    return {
      ...build,
      slots: slots.map((slot: { power: string; enhancement: number }, i: number) => ({
        ...slot,
        boosted: ((boosted[i >> 3] ?? 0) & (1 << (i & 7))) !== 0,
      })),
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
