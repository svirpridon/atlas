import { useState } from "react";

import { build, unset } from "../serde/build.ts";

interface Hero {
  archetype: null | string;
  powersets: string[];
}

export default function useHero() {
  const [hash, setHash] = useState(window.location.hash);
  window.addEventListener("hashchange", () => {
    setHash(window.location.hash);
  });

  let hero: Hero = { archetype: null, powersets: [] };

  if (hash) {
    hero = build.fromBuffer(Buffer.from(hash.substring(1), "base64"));
  }

  function setHero(updates) {
    console.log("setHero");
    console.log(updates);
    const updated = { ...hero, ...updates };
    const buf = build.toBuffer(updated);
    window.location.href = "#" + buf.toString("base64");
  }

  return [hero, setHero];
}
