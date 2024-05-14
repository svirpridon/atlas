import Grid from "@mui/material/Unstable_Grid2";

import Archetype from "./components/archetype.tsx";
import PowerSet from "./components/powerset.tsx";

// this needs a real loading method
import { City } from "./models/city.ts";
import data from "./data.json";

const city = City.fromIntermediate(data);

import useHero from "./models/hero.ts";

// References:
// * https://pierrehedkvist.com/posts/react-state-url
// * https://www.scottantipa.com/store-app-state-in-urls
//
// Going to want context to pass state without all the silly props stuff
// * https://react.dev/learn/passing-data-deeply-with-context
//
// Libraries I picked:
// * import avro from "avro-js"; // to eliminate keys and handle schema revs
// * import pako from "pako"; // for compression
//
// City of Heroes validation rules
// * https://homecoming.wiki/wiki/Leveling_Chart
// * https://homecoming.wiki/wiki/Enhancements
// * https://homecoming.wiki/wiki/Enhancement_Diversification

export default function Builder() {
  // FIXME: make setHero more like a reducer so you pass it an op and
  // value and it internally dispatches to make it happen properly with
  // business rules.
  const [hero, setHero] = useHero();

  const {
    archetype,
    primary,
    secondary,
    epic,
    archetypes,
    primaries,
    secondaries,
    epics,
  } = city.forHero(hero);

  // FIXME: disable conflicting primaries/secondaries
  //
  // TODO: should all powersets be selected via multiselect and
  // a very complicated disabling logic? Would need to use groupBy
  // and deal with ordering the groups.
  //  * it'd simplify the avro substantially -- just an array of powerset
  //  * but is it hard to use? Or is hard to use acceptable since it is a
  //    one-time cost as you set up a build?
  return (
    <>
      <Grid container spacing={2}>
        <Grid xs={12} sm={6} md={4} lg={3}>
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
        <Grid xs={12} sm={6} md={4} lg={3}>
          <PowerSet
            sets={primaries}
            value={primary}
            // type: model.PowerSet
            onChange={value => setHero({ primary: value.name })}
          />
        </Grid>
        <Grid xs={12} sm={6} md={4} lg={3}>
          <PowerSet
            sets={secondaries}
            value={secondary}
            // type: model.PowerSet
            onChange={value => setHero({ secondary: value.name })}
          />
        </Grid>
        <Grid xs={12} sm={6} md={4} lg={3}>
          <PowerSet
            sets={epics}
            value={epic}
            // type: model.PowerSet
            onChange={value => setHero({ epic: value.name })}
          />
        </Grid>
      </Grid>
    </>
  );
        /*
         * FIXME: use a Multiselect for the pools so they can pick up to 4?
         *
        { 
          pools.map(
            (pool, idx: number) => (
              <Grid xs={12} sm={6} md={4} lg={3} key={idx}>
                <PowerSet
                  sets={city.pools}
                  value={pools[idx]}
                  onChange={
                    (value) => {
                      const nextPools = pools.slice();
                      nextPools[idx] = value;
                      setPools(nextPools);
                    }
                  }
                />
              </Grid>
            )
          )
        }
      </Grid>
      <div>
        { hero.length }
        :
        { hero }
      </div>
    </>
  );
 /* */
}

