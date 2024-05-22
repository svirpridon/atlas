import { useMemo } from "react";

import Basics from "./components/basics.tsx";
import Powers from "./components/powers.tsx";

import { City } from "./models/city.ts";
import { useHero } from "./hero.ts";

// this needs a real loading method
import data from "./data.json";
const city = City.fromIntermediate(data as unknown as City);

import { ruleset } from "./rules/data.ts";
console.log(ruleset);

// Going to want context to pass state without all the silly props stuff
// * https://react.dev/learn/passing-data-deeply-with-context
//
// Libraries I picked:
// * import pako from "pako"; // for compression, if needed
//
// City of Heroes validation rules
// * https://homecoming.wiki/wiki/Leveling_Chart
// * https://homecoming.wiki/wiki/Enhancements
// * https://homecoming.wiki/wiki/Enhancement_Diversification

// TODO
// create a rules/ directory with base models that know how to calculate stuff
//   archetypes
//     primary powersets
//     secondary powersets
//     epic powersets
//   pool powersets
//   inherent powers (rest, etc)
//   boosts
// then add a rules/data directory where reprocessing can write out object trees
// using those base models, which represent different versions of the game
// eg "homecoming-20240227_5928" for when I may want to support different game
// servers or different versions of servers.
//
// Most of the react component calculations should move to the rules -- so things
// like power conflicts, etc.
//
// rules basically replaces models/ without the jank of marshalling all the data.
// The question it leaves me is should it be avro. That'd serialize down smaller
// because I can reuse all the enums that I will need to write out strings for
// the build data itself.
//
// Might be reasonable to use getters and setters to store string values via the
// avro enums using avro_enum.symbols[idx] and avro_enum.symbols.indexOf("str")
export default function Builder() {
  const [hero, setHero] = useHero();

  const { archetypes, archetype_selected, powersets, powersets_selected, powers, powers_selected } = useMemo(
    () => city.forHero(hero),
    [hero],
  );

  return (
    <>
      <Basics
        archetypes={archetypes}
        archetype_selected={archetype_selected}
        powersets={powersets}
        powersets_selected={powersets_selected}
        setHero={setHero}
      />
      <Powers powers={powers} powers_selected={powers_selected} setHero={setHero} />
    </>
  );
}
