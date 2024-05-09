import avro from "avro-js";

import { Archetype } from "./Archetype.tsx";
import { PowersetName } from "./PowersetName.tsx";
import { EpicName } from "./EpicName.tsx";
import { PoolName } from "./PoolName.tsx";
import { PowerName } from "./PowerName.tsx";

const Enhancement = avro.parse({
  name: "Enhancement",
  type: "record",
  fields: [
    {name: "enhancement", type: "int"}, // EnhancementName
    {name: "level", type: "int"},
    {name: "relativelevel", type: "int"},
  ]
});

/*
const Power = avro.parse({
  name: "Power",
  type: "record",
  fields: [
    {name: "power", type: PowerName},
    {name: "slots", type: { type: "array", items: Enhancement }, default: [] },
  ]
});
/* */

const Build = avro.parse({
  name: "Build",
  type: "record",
  fields: [
    {name: "archetype", type: ["null", Archetype]},
    {name: "primary", type: ["null", PowersetName]},
    {name: "secondary", type: ["null", PowersetName]},
    {name: "epic", type: ["null", EpicName]},
    {name: "pools", type: { type: "array", items: PoolName }, default: [] },
    {name: "powers", type: { type: "array", items: PowerName }, default: [] },
    // {name: "enhancements", type: { type: "array", items: Enhancement }, default: [] },
  ]
});
export { Build };
