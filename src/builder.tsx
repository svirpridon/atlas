import { useCallback, useEffect, useMemo, useState } from "react";
import { deflate, inflate } from "pako";

import { build } from "./avro";
import { powerSymbol } from "./avro/power.ts";
import { AvroHero, Hero } from "./models";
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

// TODO
// The question it leaves me is should it be avro. That'd serialize down smaller
// because I can reuse all the enums that I will need to write out strings for
// the build data itself.
//
// Might be reasonable to use getters and setters to store string values via the
// avro enums using avro_enum.symbols[idx] and avro_enum.symbols.indexOf("str")
//
// There should be an encoding version in the URL. Then if the encoding
// ever needs to change, a new version can be rolled out and migrated from
// the old encoding to the new encoding. Doing so would require maintaining
// the old encoding forever, or abandoning saved links which is a bit annoying.

export default function Builder() {
  const [hash, setHash] = useState<string>(window.location.hash);
  window.addEventListener("hashchange", () => setHash(window.location.hash));

  const hero: Hero = useMemo(() => {
    if (hash) {
      const data = Buffer.from(hash.substring(1), "base64");
      const hero: AvroHero = build.fromBuffer(Buffer.from(inflate(data)));
      return new Hero(ruleset, hero);
    } else {
      return new Hero(ruleset, {
        name: "",
        archetype: null,
        powersets: [],
        powers: [],
        slots: [],
      });
    }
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
        slots: merged.slots.map((slot) => ({ ...slot, power: powerSymbol(slot.power) })),
      };
      const buf = Buffer.from(deflate(build.toBuffer(updated)));
      window.location.href = "#" + buf.toString("base64");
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
