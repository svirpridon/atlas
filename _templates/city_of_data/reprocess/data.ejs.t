---
to: src/rules/data.ts
---

// @generated
// FIXME: there has to be a way to DRY up these powersets.forEach loops

import {
  Ruleset,
  Archetype,
  PrimaryPowerSet,
  SecondaryPowerSet,
  EpicPowerSet,
  PoolPowerSet,
  Power,
} from "./ruleset.ts";

const epics: Array<EpicPowerSet> = [
<% epics.forEach(function(epic){ -%>
  new EpicPowerSet({
    name: "<%- epic.name.toLowerCase() %>",
    full_name: "<%- epic.display_fullname.replace(/ /g, '_') %>",
    display_name: "<%- epic.display_name %>",
    powers: new Map<string, Power>([
<%    epic.powers.forEach(function(power){ -%>
      ["<%- power.name %>", new Power({
        name: "<%- power.name %>",
        full_name: "<%- power.full_name %>",
        display_name: "<%- power.display_name %>",
        icon: "<%- power.icon %>",
        requires: "<%- power.requires %>",
        auto_issue: <%- power.auto_issue %>,
        available_level: <%- power.available_level %>,
      })],
<%    }) -%>
    ]),
  }),
<% }); -%>
];

const pools = new Map<string, PoolPowerSet>([
<% pools.forEach(function(pool){ -%>
  ["<%- pool.name.toLowerCase() %>", new PoolPowerSet({
    name: "<%- pool.name.toLowerCase() %>",
    full_name: "<%- pool.display_fullname.replace(/ /g, '_') %>",
    display_name: "<%- pool.display_name %>",
    powers: new Map<string, Power>([
<%    pool.powers.forEach(function(power){ -%>
      ["<%- power.name %>", new Power({
        name: "<%- power.name %>",
        full_name: "<%- power.full_name %>",
        display_name: "<%- power.display_name %>",
        icon: "<%- power.icon %>",
        requires: "<%- power.requires %>",
        auto_issue: <%- power.auto_issue %>,
        available_level: <%- power.available_level %>,
      })],
<%    }) -%>
    ]),
  })],
<% }); -%>
]);

const archetypes = new Map<string, Archetype>([
<% archetypes.forEach(function(at){ -%>
  ["<%- at.name %>", new Archetype({
    name: "<%- at.name.toLowerCase() %>",
    display_name: "<%- at.display_name %>",
    icon: "<%- at.icon %>",
    primaries: new Map<string, PrimaryPowerSet>([
<%    at.primaries.forEach(function(ps){ -%>
      [
        "<%- ps.name %>", 
        new PrimaryPowerSet({
          name: "<%- ps.name.toLowerCase() %>",
          full_name: "<%- ps.display_fullname.replace(/ /g, '_') %>",
          display_name: "<%- ps.display_name %>",
          powers: new Map<string, Power>([
<%          ps.powers.forEach(function(power){ -%>
            ["<%- power.name %>", new Power({
              name: "<%- power.name %>",
              full_name: "<%- power.full_name %>",
              display_name: "<%- power.display_name %>",
              icon: "<%- power.icon %>",
              requires: "<%- power.requires %>",
              auto_issue: <%- power.auto_issue %>,
              available_level: <%- power.available_level %>,
            })],
<%          }) -%>
          ]),
        })
      ],
<%    }) -%>
    ]),
    secondaries: new Map<string, SecondaryPowerSet>([
<%    at.secondaries.forEach(function(ps){ -%>
      [
        "<%- ps.name %>", 
        new SecondaryPowerSet({
          name: "<%- ps.name.toLowerCase() %>",
          full_name: "<%- ps.display_fullname.replace(/ /g, '_') %>",
          display_name: "<%- ps.display_name %>",
          powers: new Map<string, Power>([
<%          ps.powers.forEach(function(power){ -%>
            ["<%- power.name %>", new Power({
              name: "<%- power.name %>",
              full_name: "<%- power.full_name %>",
              display_name: "<%- power.display_name %>",
              icon: "<%- power.icon %>",
              requires: "<%- power.requires %>",
              auto_issue: <%- power.auto_issue %>,
              available_level: <%- power.available_level %>,
            })],
<%          }) -%>
          ]),
        })
      ],
<%    }) -%>
    ]),
    epics: new Map<string, EpicPowerSet>(
      epics.filter(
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
});
