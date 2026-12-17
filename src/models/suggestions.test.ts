import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { SPINES_SONIC_FULL, heroFrom, powerNamed, withSlots } from "../test/builds.ts";
import { enhancementId } from "../avro/index.ts";
import { symbolOf } from "../avro/power.ts";
import { suggestSlotting } from "./suggestions.ts";
import { enhancementProblem } from "./validation.ts";

describe("quickslot suggestions", () => {
  const hero = heroFrom(SPINES_SONIC_FULL);

  for (const name of ["Stamina", "Fire Ball", "Sonic Diffusion", "Lunge"]) {
    it(`for ${name}: most used first, and slottable here`, () => {
      const power = powerNamed(hero, name);
      const suggestions = suggestSlotting(hero, power);
      assert.ok(suggestions.length > 0);
      const shares = suggestions.map((suggestion) => suggestion.share);
      assert.deepEqual(
        shares,
        [...shares].sort((a, b) => b - a),
      );
      for (const { pieces } of suggestions) {
        assert.ok(pieces.length <= 6);
        for (const piece of pieces) {
          assert.equal(enhancementProblem(hero.rules, power, piece), null);
          // Archetype and winter pieces in the version a level 50 character slots.
          assert.equal(hero.rules.pieceAt(piece.name, 50), piece.name);
        }
      }
    });
  }

  it("list pieces in the order the power shows them, and mark the one slotted now", () => {
    const power = powerNamed(hero, "Fire Ball");
    const [first] = suggestSlotting(hero, power);
    const others = hero.serialize().slots.filter((slot) => slot.power !== symbolOf(power));
    const mine = first.pieces.toReversed().map((piece) => ({
      power: symbolOf(power),
      enhancement: enhancementId(piece.name),
      boosted: false,
    }));
    const slotted = withSlots(hero, [...others, ...mine]);
    const shown = slotted.slotsFor(power).map((slot) => slot.enhancement!.name);
    const again = suggestSlotting(slotted, power);
    const same = again.find((suggestion) => suggestion.slotted)!;
    assert.deepEqual(
      same.pieces.map((piece) => piece.name),
      shown,
    );
    assert.equal(again.filter((suggestion) => suggestion.slotted).length, 1);
  });
});
