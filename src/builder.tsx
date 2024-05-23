import { useEffect, useMemo } from "react";

import Basics from "./components/basics.tsx";
import Powers from "./components/powers.tsx";

import { useHero } from "./hero.ts";
import { ruleset } from "./rules/data.ts";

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
// The question it leaves me is should it be avro. That'd serialize down smaller
// because I can reuse all the enums that I will need to write out strings for
// the build data itself.
//
// Might be reasonable to use getters and setters to store string values via the
// avro enums using avro_enum.symbols[idx] and avro_enum.symbols.indexOf("str")
export default function Builder() {
  const [hero, setHero] = useHero();

  const { archetypes, archetype_selected, powersets, powersets_selected, powers, powers_selected } = useMemo(
    () => ruleset.forHero(hero),
    [hero],
  );

  useEffect(() => {
    const [pri, sec, ] = powersets_selected;
    document.title = `${pri?.display_name}/${sec?.display_name} ${archetype_selected?.display_name}`
  });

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
