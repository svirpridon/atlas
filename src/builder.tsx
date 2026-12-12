import { useEffect, useMemo, useState } from "react";

import { decodeBuild, encodeBuild } from "./avro";
import { powerSymbol } from "./avro/power.ts";
import { AvroHero, AvroSlot, Hero } from "./models";
import { ruleset } from "./data";

import Basics from "./components/basics.tsx";
import Powers from "./components/powers.tsx";
import Overview, { View } from "./components/overview.tsx";
import PowerDetail, { useHoveredPower } from "./components/detail.tsx";
import { ClickMode, DEFAULT_FURY, computeTotals } from "./models/totals.ts";

// Going to want context to pass state without all the silly props stuff
// * https://react.dev/learn/passing-data-deeply-with-context
//
// City of Heroes validation rules
// * https://homecoming.wiki/wiki/Leveling_Chart
// * https://homecoming.wiki/wiki/Enhancements
// * https://homecoming.wiki/wiki/Enhancement_Diversification

const EMPTY_BUILD: AvroHero = { name: "", archetype: null, powersets: [], powers: [], slots: [] };

// How the components change the build: the fields given replace the hero's, and the result
// goes in the URL.
export type SetHero = (updates: Partial<AvroHero>) => void;

export default function Builder() {
  const [hash, setHash] = useState<string>(window.location.hash);
  useEffect(() => {
    const onHashChange = () => setHash(window.location.hash);
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  const hero: Hero = useMemo(() => {
    // A link that doesn't decode (mistyped, or cut short by a chat app) opens a new build.
    return new Hero(ruleset, (hash.length > 1 && decodeBuild(hash.substring(1))) || EMPTY_BUILD);
  }, [hash]);

  const setHero: SetHero = (updates) => {
    const merged = { ...hero.serialize(), ...updates };
    // Builds store powers as avro enum symbols, not raw game names.
    const updated = {
      ...merged,
      powers: merged.powers.map(powerSymbol),
      slots: merged.slots.map((slot: AvroSlot) => ({ ...slot, power: powerSymbol(slot.power) })),
    };
    window.location.href = "#" + encodeBuild(updated);
  };

  useEffect(() => {
    document.title = hero.description;
  }, [hero]);

  // How click buffs count and how much Fury a Brute has are ways of looking at the build,
  // not part of it: not saved.
  const [mode, setMode] = useState<ClickMode>("perma");
  const [fury, setFury] = useState(DEFAULT_FURY);
  const totals = useMemo(() => computeTotals(hero, mode, fury), [hero, mode, fury]);
  const view: View = { mode, setMode, fury, setFury };
  // The power under the pointer, for its details beside the list.
  const [hovered, setHovered] = useHoveredPower();

  // Wide windows: the character's setup and numbers in a sidebar, the powers beside it, and
  // hover details in the space left over. Narrow ones stack them (see index.css).
  return (
    <div className="builder-layout">
      <div className="builder-sidebar">
        <Basics hero={hero} setHero={setHero} />
        <Overview hero={hero} totals={totals} view={view} />
      </div>
      <Powers hero={hero} setHero={setHero} totals={totals} hovered={hovered} onHover={setHovered} />
      <PowerDetail hero={hero} totals={totals} power={hovered} />
    </div>
  );
}
