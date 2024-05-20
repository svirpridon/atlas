import Grid from "@mui/material/Unstable_Grid2";

import Archetype from "./components/archetype.tsx";
import PowerSets from "./components/powerset.tsx";

// this needs a real loading method
import { City } from "./models/city.ts";
import data from "./data.json";

const city = City.fromIntermediate(data);

import useHero from "./models/hero.ts";

// Going to want context to pass state without all the silly props stuff
// * https://react.dev/learn/passing-data-deeply-with-context
//
// Libraries I picked:
// * import pako from "pako"; // for compression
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
          <Archetype 
            archetypes={archetypes}
            value={archetype}
            // type: model.Archetype
            onChange={value => setHero({
              archetype: value.name,
              primary: null,
              secondary: null,
              epic: null,
            })}
          />
        </Grid>
        <Grid xs={12} sm={7} md={9} lg={9} xl={10}>
          <PowerSets
          // It'd be cool if when you picked a primary this would scroll
          // the window to the secondaries, and similar secondary/epics
            available={powersets_available}
            selected={powersets_selected}
            disabled={powersets_disabled}
            onChange={value => setHero({ powersets: value.map((e) => e.name) })}
          />
        </Grid>
      </Grid>
    </>
  );
}
