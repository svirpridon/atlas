---
to: src/serde/powerset.ts
---

import avro from "avsc";

/*
 * New powers must be added to the bottom of the list **ONLY**.
 *
 * Adding things in the middle (in their block) or at the start
 * of the list will corrupt existing builds.
 *
 * The existing pool powers have been sorted first. Earlier entries use
 * less bytes when serialized, so prioritizing the pool powers which
 * everyone takes mulitple of them is best use of the early (1 byte)
 * encoding vs powerset powers or epics.
 */

export const powerset = avro.Type.forSchema({
  name: "powerset",
  type: "enum",
  symbols: [
    // Pools
<% pools.forEach(function(ps){ -%>
    "<%- ps.name.toLowerCase() %>",
<% }) -%>
    // Epics
<% epics.forEach(function(ps){ -%>
    "<%- ps.name.toLowerCase() %>",
<% }) -%>
    // Primary/secondary
<% main.forEach(function(ps){ -%>
    "<%- ps %>",
<% }) -%>
    // Insert New Entries Here
  ],
});
