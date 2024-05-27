import avro from "avsc";

// eslint-disable-next-line  @typescript-eslint/no-unused-vars
import { archetype } from "./archetype.ts";
// import { enhancement } from "./enchnacement.ts";
import { powerset } from "./powerset.ts";
import { power } from "./power.ts";

const slot = avro.Type.forSchema({
  name: "slot",
  type: "record",
  fields: [
    // What power this slot goes in (by name)
    { name: "power", type: power },
    // What enhancement is in this slot
    { name: "enhancement", type: "int" },
    // What level is the enhancement
    { name: "level", type: "int" },
    // What is the relative level; eg 50+5 for IOs
    { name: "relativeLevel", type: "int" },
  ],
});

export const build = avro.Type.forSchema({
  name: "build",
  type: "record",
  fields: [
    { name: "name", type: "string", default: "" },
    { name: "archetype", type: ["null", "archetype"], default: null },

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
    // Slots filled go here. Order doesn't matter, slots
    { name: "slots", type: { type: "array", items: slot }, default: [] },
  ],
});
