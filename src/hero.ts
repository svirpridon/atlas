import { useState } from "react";

import { build } from "./serde/build.ts";

export interface Hero {
  archetype: null | string;
  powersets: string[];
}

export interface UpdateHero {
  archetype?: null | string;
  powersets?: string[];
}

export interface IsetHero {
  (updates: UpdateHero): void;
}

export function useHero(): [Hero, IsetHero] {
  const [hash, setHash] = useState<string>(window.location.hash);
  window.addEventListener("hashchange", () => setHash(window.location.hash));

  let hero: Hero = { archetype: null, powersets: [] };
  if (hash) {
    hero = build.fromBuffer(Buffer.from(hash.substring(1), "base64"));
  }

  function setHero(updates: UpdateHero): void {
    const updated = { ...hero, ...updates };
    // Need to do some sort of validator to drop powers that don't match this at
    const buf = build.toBuffer(updated);
    window.location.href = "#" + buf.toString("base64");
  }

  return [hero, setHero];
}
