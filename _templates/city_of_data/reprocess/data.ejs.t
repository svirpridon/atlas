---
to: src/rules/data.ts
---

// @generated

import {
  Ruleset,
  Archetype,
  PowerSet,
  PrimaryPowerSet,
  SecondaryPowerSet,
  EpicPowerSet,
  PoolPowerSet,
  Power,
} from "./ruleset.ts";

const boosts = <%- include(`${templates}/city_of_data/powerset.text`, {klass: "PowerSet", data: boosts, type: "Enhancement"}); %>;
const pools = <%- include(`${templates}/city_of_data/powerset.text`, {klass: "PoolPowerSet", data: pools, type: "Pool"}); %>;
const epics = <%- include(`${templates}/city_of_data/powerset.text`, {klass: "EpicPowerSet", data: epics, type: "Epic"}); %>;

const archetypes = new Map<string, Archetype>([
<% archetypes.forEach(function(at){ -%>
  ["<%- at.name %>", new Archetype({
    name: "<%- at.name.toLowerCase() %>",
    display_name: "<%- at.display_name %>",
    icon: "<%- at.icon %>",
    powersets: new Map<string, PowerSet>([
      ...<%- include(`${templates}/city_of_data/powerset.text`, {variable: "primaries:", klass: "PrimaryPowerSet", data: at.primaries, type: "Primary"}); -%>,
      ...<%- include(`${templates}/city_of_data/powerset.text`, {variable: "secondaries:", klass: "SecondaryPowerSet", data: at.secondaries, type: "Secondary"}); -%>,
      ...new Map<string, EpicPowerSet>(
        [...epics.values()].filter(
          (epic) => [...epic.powers.values()].some((power) => power.requires.includes("$archetype == @Class_<%- at.display_name.replace(' ', '_') %>"))
        ).map((epic) => [epic.name, epic])
      ),
      ...pools,
    ]),
  })],
<% }) -%>
]);

export const ruleset = new Ruleset({
  revision: "<%- revision %>",
  archetypes: archetypes,
  boosts: boosts,
});
