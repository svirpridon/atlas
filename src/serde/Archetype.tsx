import avro from "avro-js";

/*
 * To make the avro enums work, note that new entries must always be added
 * to the bottom of each list.
 */

const Archetype = avro.parse({
  name: "Archetype",
  type: "enum",
  symbols: [
    "arachnos_soldier",
    "arachnos_widow",
    "blaster",
    "brute",
    "controller",
    "corruptor",
    "defender",
    "dominator",
    "mastermind",
    "peacebringer",
    "scrapper",
    "sentinel",
    "stalker",
    "tanker",
    "warshade"
  ]
});

export { Archetype };
