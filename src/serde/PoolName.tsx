import avro from "avro-js";

/*
 * To make the avro enums work, note that new entries must always be added
 * to the bottom of each list.
 */

const PoolName = avro.parse({
  name: "PoolName",
  type: "enum",
  symbols: [
    "Experimentation",
    "Fighting",
    "Fitness",
    "Flight",
    "Force_of_Will",
    "Gadgetry",
    "Invisibility",
    "Leadership",
    "Leaping",
    "Manipulation",
    "Medicine",
    "Sorcery",
    "Speed",
    "Teleportation",
    "Utility_Belt"
  ]
});

export { PoolName }
