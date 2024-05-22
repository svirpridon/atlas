import { useCallback, useMemo, useState } from "react";

import { build } from "./serde/build.ts";

export interface Hero {
  archetype: null | string;
  powersets: Array<string>;
  powers: Array<string>;
}

export interface UpdateHero {
  archetype?: string;
  powersets?: Array<string>;
  powers?: Array<string>;
}

export interface IsetHero {
  (updates: UpdateHero): void;
}

export function useHero(): [Hero, IsetHero] {
  const [hash, setHash] = useState<string>(window.location.hash);
  window.addEventListener("hashchange", () => setHash(window.location.hash));

  const hero: Hero = useMemo(() => {
    if (hash) {
      return build.fromBuffer(Buffer.from(hash.substring(1), "base64"));
    } else {
      return { archetype: null, powersets: [], powers: [] };
    }
  }, [hash]);

  const setHero = useCallback(
    (updates: UpdateHero) => {
      console.log("setHero");
      console.log(updates);
      const updated = { ...hero, ...updates };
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
