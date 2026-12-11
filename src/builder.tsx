import { useCallback, useEffect, useMemo, useState } from "react";

import { decodeBuild, encodeBuild } from "./avro";
import { powerSymbol } from "./avro/power.ts";
import { AvroHero, AvroSlot, Hero } from "./models";
import { ruleset } from "./data";

import Basics from "./components/basics.tsx";
import Powers from "./components/powers.tsx";

// Going to want context to pass state without all the silly props stuff
// * https://react.dev/learn/passing-data-deeply-with-context
//
// City of Heroes validation rules
// * https://homecoming.wiki/wiki/Leveling_Chart
// * https://homecoming.wiki/wiki/Enhancements
// * https://homecoming.wiki/wiki/Enhancement_Diversification

const EMPTY_BUILD: AvroHero = { name: "", archetype: null, powersets: [], powers: [], slots: [] };

export default function Builder() {
  const [hash, setHash] = useState<string>(window.location.hash);
  window.addEventListener("hashchange", () => setHash(window.location.hash));

  const hero: Hero = useMemo(() => {
    // A link that doesn't decode (mistyped, or cut short by a chat app) opens a new build.
    return new Hero(ruleset, (hash.length > 1 && decodeBuild(hash.substring(1))) || EMPTY_BUILD);
  }, [hash]);

  const setHero = useCallback(
    (updates: Partial<AvroHero>) => {
      console.log("setHero");
      console.log(updates);
      const merged = { ...hero.serialize(), ...updates };
      // Builds store powers as avro enum symbols, not raw game names.
      const updated = {
        ...merged,
        powers: merged.powers.map(powerSymbol),
        slots: merged.slots.map((slot: AvroSlot) => ({ ...slot, power: powerSymbol(slot.power) })),
      };
      window.location.href = "#" + encodeBuild(updated);
    },
    [hero],
  );

  useEffect(() => {
    document.title = hero.description;
  }, [hero]);

  return (
    <>
      <Basics hero={hero} setHero={setHero} />
      <Powers hero={hero} setHero={setHero} />
    </>
  );
}
