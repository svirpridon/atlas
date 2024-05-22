import Basics from "./components/basics.tsx";

import { City } from "./models/city.ts";
import { useHero } from "./hero.ts";

// this needs a real loading method
import data from "./data.json";
const city = City.fromIntermediate(data as unknown as City);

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

export default function Builder() {
  const [hero, setHero] = useHero();

  const { archetypes, archetype_selected, powersets, powersets_selected, powers } = city.forHero(hero);

  return (
    <>
      <Basics
        archetypes={archetypes}
        archetype_selected={archetype_selected}
        powersets={powersets}
        powersets_selected={powersets_selected}
        setHero={setHero}
      />
      <ul>
        {powers.map((power) => (
          <li key={power.name}>{power.display_name}</li>
        ))}
      </ul>
    </>
  );
}
