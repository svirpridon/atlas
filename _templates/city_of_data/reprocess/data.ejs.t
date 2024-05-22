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

<%- include(`${templates}/city_of_data/powerset.text`, {variable: "const boosts =", klass: "PowerSet", data: boosts}); %>;
<%- include(`${templates}/city_of_data/powerset.text`, {variable: "const pools =", klass: "PoolPowerSet", data: pools}); %>;
<%- include(`${templates}/city_of_data/powerset.text`, {variable: "const epics =", klass: "EpicPowerSet", data: epics}); %>;

const archetypes = new Map<string, Archetype>([
<% archetypes.forEach(function(at){ -%>
  ["<%- at.name %>", new Archetype({
    name: "<%- at.name.toLowerCase() %>",
    display_name: "<%- at.display_name %>",
    icon: "<%- at.icon %>",
<%- include(`${templates}/city_of_data/powerset.text`, {variable: "primaries:", klass: "PrimaryPowerSet", data: at.primaries}); %>,
<%- include(`${templates}/city_of_data/powerset.text`, {variable: "secondaries:", klass: "SecondaryPowerSet", data: at.secondaries}); %>,
    epics: new Map<string, EpicPowerSet>(
      [...epics.values()].filter(
        (epic) => [...epic.powers.values()].some((power) => power.requires.includes("$archetype == @Class_<%- at.display_name.replace(' ', '_') %>"))
      ).map((epic) => [epic.name, epic])
    ),
    pools: pools,
  })],
<% }) -%>
]);

export const ruleset = new Ruleset({
  revision: "<%- revision %>",
  archetypes: archetypes,
  boosts: boosts,
});
