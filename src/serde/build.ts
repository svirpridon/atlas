import avro from "avsc";

import { archetype } from "./archetype.ts";
import { epic, pool, powerset } from "./powerset.ts";
// powers are fine but should be sorted pools, epics, pri/sec
// because pools are more common picks (4 of 10) vs epics
// (1 of 50) vs pri/sec (1 of 150) and that will have the
// shortest encodings go to the most common powers.
//import { powername } from "./power.ts";

/*
const slot = avro.Type.forSchema({
  name: "slot",
  type: "record",
  fields: [
    {name: "enhancement", type: "int"}, // EnhancementName
    {name: "level", type: "int"},
    {name: "relativelevel", type: "int"},
  ]
});

const power = avro.Type.forSchema({
  name: "power",
  type: "record",
  fields: [
    {name: "power", type: powername},
    {name: "slots", type: { type: "array", items: slot }, default: [] },
  ]
});
/* */

export const build = avro.Type.forSchema({
  name: "build",
  type: "record",
  fields: [
    {name: "archetype", type: archetype},
    {name: "primary", type: ["null", powerset], default: null},
    {name: "secondary", type: ["null", powerset], default: null},
    {name: "epic", type: ["null", epic], default: null},
    /*
    {name: "pools", type: { type: "array", items: pool }, default: [] },
    {name: "picks", type: { type: "array", items: power }, default: [] },
    /* */
  ]
});
