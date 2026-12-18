import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { describe, it } from "node:test";

import { ruleset } from "../data/index.ts";
import type { Power, PowerSet } from "../rules";
import { archetype } from "./archetype.ts";
import { enhancementSymbols } from "./enhancement.ts";
import { INHERENTS } from "./index.ts";
import { incarnateSymbols } from "./incarnate.ts";
import { power, symbolOf } from "./power.ts";
import { powerset } from "./powerset.ts";

// A build link stores powers, powersets, archetypes, enhancements and incarnates as their
// place in these lists. Links people have shared rely on every place staying put.
const lists: Record<string, Array<string>> = {
  power: (power as unknown as { symbols: Array<string> }).symbols,
  powerset: (powerset as unknown as { symbols: Array<string> }).symbols,
  archetype: (archetype as unknown as { symbols: Array<string> }).symbols,
  enhancement: enhancementSymbols,
  incarnate: incarnateSymbols,
  inherent: INHERENTS,
};

// Each list's length and a hash of it when it was last checked. Lists only grow: new names go
// on the end, so these stay right. To protect names added since, put the new values here (a
// failing test prints them).
const FROZEN: Record<string, [number, string]> = {
  power: [1257, "a829fc5c3f731ac4"],
  powerset: [227, "9e7131099ace4f7f"],
  archetype: [15, "6b1ef83f3e75ef9e"],
  enhancement: [2292, "6003f98dffc56970"],
  incarnate: [105, "56e48813207257e3"],
  inherent: [6, "7bb2e7345f5566aa"],
};

const hash = (names: Array<string>) => createHash("sha256").update(names.join("\n")).digest("hex").slice(0, 16);

const archetypes = [...ruleset.archetypes.values()];

describe("build link symbols", () => {
  for (const [name, [length, frozen]] of Object.entries(FROZEN)) {
    it(`keep every ${name} where it was`, () => {
      const list = lists[name];
      assert.ok(list.length >= length, `the ${name} list lost names: links made before now read wrong`);
      assert.equal(
        hash(list.slice(0, length)),
        frozen,
        `the first ${length} ${name} names changed: links made before now read wrong. Add names at the end only. ` +
          `(With only names added, the list is now [${list.length}, "${hash(list)}"].)`,
      );
    });
  }

  it("name every archetype and powerset", () => {
    const archetypeNames = new Set(lists.archetype);
    const powersetNames = new Set(lists.powerset);
    for (const at of archetypes) {
      assert.ok(archetypeNames.has(at.name), `${at.name} needs adding to the end of src/avro/archetype.ts`);
      for (const set of at.powersets.values()) {
        assert.ok(powersetNames.has(set.name), `${set.name} needs adding to the end of src/avro/powerset.ts`);
      }
    }
  });

  it("name every power", () => {
    const symbols = new Set(lists.power);
    const missing = new Set<string>();
    for (const at of archetypes) {
      for (const set of at.powersets.values()) {
        for (const each of set._powers) {
          if (!symbols.has(symbolOf(each))) {
            missing.add(`${each.full_name} (${symbolOf(each)})`);
          }
        }
      }
    }
    assert.deepEqual([...missing], [], "these powers need their symbols adding to the end of src/avro/power.ts");
  });

  it("store the toggle of every inherent power", () => {
    for (const each of ruleset.inherents._powers) {
      assert.ok(INHERENTS.includes(symbolOf(each)), `${each.full_name} needs adding to the end of INHERENTS`);
    }
  });

  // Granted powers aren't stored, so only powers that can be picked or slotted count.
  it("tell apart every two powers one build can have", () => {
    const stored = (set: PowerSet) => set._powers.filter((each) => !each.auto_issue);
    const clashes = new Set<string>();
    for (const at of archetypes) {
      const sets = [...at.powersets.values()];
      const together = (a: PowerSet, b: PowerSet) => a.category !== b.category || a.maxSelected > 1;
      const groups: Array<Array<Power>> = [];
      sets.forEach((a, i) => {
        groups.push([...stored(a), ...ruleset.inherents._powers]);
        sets.slice(i + 1).forEach((b) => together(a, b) && groups.push([...stored(a), ...stored(b)]));
      });
      for (const group of groups) {
        const seen = new Map<string, Power>();
        for (const each of group) {
          const other = seen.get(symbolOf(each));
          if (other && other !== each) {
            clashes.add(`${other.full_name} / ${each.full_name}`);
          }
          seen.set(symbolOf(each), each);
        }
      }
    }
    assert.deepEqual([...clashes], [], "one of each pair needs storing by its full name (see renamed in power.ts)");
  });
});
