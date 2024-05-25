import { useCallback, useMemo, useState } from "react";

import { build } from "./avro/build.ts";
import { AvroHero, Hero } from "./models/hero.ts";
import { ruleset } from "./rules/data.ts";

type setHeroType = (updates: Partial<AvroHero>) => void;

export function useHero(): [Hero, setHeroType] {
  const [hash, setHash] = useState<string>(window.location.hash);
  window.addEventListener("hashchange", () => setHash(window.location.hash));

  const hero: Hero = useMemo(() => {
    if (hash) {
      const data = Buffer.from(hash.substring(1), "base64");
      const hero: AvroHero = build.fromBuffer(data);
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
      const updated = { ...hero.serialize(), ...updates };
      // Need to do some sort of validator to drop powers that don't match this at
      // but that'd actually be better done on load as the hero is being examined
      // from the avro that was loaded above in `if (hash)`
      const buf = build.toBuffer(updated);
      window.location.href = "#" + buf.toString("base64");
    },
    [hero],
  );

  return [hero, setHero];
}
