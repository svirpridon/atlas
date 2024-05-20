import Grid from "@mui/material/Unstable_Grid2";

import ArchetypeDropdown from "./components/archetype.tsx";
import PowerSets from "./components/powerset.tsx";

import { Archetype, City, PowerSet } from "./models/city.ts";
import { useHero } from "./models/hero.ts";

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

  const {
    archetypes,
    archetype,
    powersets_available,
    powersets_selected,
    powersets_disabled,
  } = city.forHero(hero);

  return (
    <>
      <Grid container spacing={2}>
        <Grid xs={12} sm={5} md={3} lg={3} xl={2}>
          <ArchetypeDropdown
            archetypes={archetypes}
            value={archetype}
            onChange={(value: Archetype) => setHero({ archetype: value.name })}
          />
        </Grid>
        <Grid xs={12} sm={7} md={9} lg={9} xl={10}>
          <PowerSets
          // It'd be cool if when you picked a primary this would scroll
          // the window to the secondaries, and similar secondary/epics
            available={powersets_available}
            selected={powersets_selected}
            disabled={powersets_disabled}
            onChange={(value: PowerSet[]) => setHero({ powersets: value.map((e) => e.name) })}
          />
        </Grid>
      </Grid>
    </>
  );
}
