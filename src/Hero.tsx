import { useState } from "react";

import Grid from "@mui/material/Unstable_Grid2";

import data from "./data.json";
import { City } from "./models/city.ts";

import Archetype from "./components/archetype.tsx";
import PowerSet from "./components/powerset.tsx";

import { Build } from "./serde/Build.tsx";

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

/*
 * add a build class where we can have methods to set the at, primary, etc.
 * then those methods can be used in the jsx controls below.
 *
 * lets us move to a single state and set the state in the methods.
 *
 * then if the state is undefined, we can decode the url to initialize the state
 * and on setState also update the url.
 */


// load object from url
// use that object's bits to dump into usestate
// wrap the setWhatever methods where you can do the logic of
//   "when change at reset pri/sec/epic"
//   "when change powerset, remove its entries from powers"
// at the end of every setWhatever method, call the "dump to url"
//   uses the state values to construct object, serialize
//   and dump into url.

function useLocationHash() {
  const [hash, setHash] = useState(window.location.hash);
  window.addEventListener("hashchange", () => setHash(window.location.hash));
  return hash;
}

const city = City.fromIntermediate(data);

export default function Hero() {
  const hash = useLocationHash();

  let build = (hash !== "") ? Build.fromBuffer(Buffer.from(hash.substring(1), "base64")) : null;
  const archetype = city.archetypes.find((el) => el.name == build?.archetype?.Archetype);
  const primary = archetype?.primaries.find((el) => el.name == build?.primary?.PowersetName);
  const secondary = archetype?.secondaries.find((el) => el.name == build?.secondary?.PowersetName);
  const epic = archetype?.epics.find((el) => el.name == build?.epic?.EpicName);

  function setArchetype(archetype) {
    const rec = {
      archetype: { Archetype: archetype.name },
      primary: null,
      secondary: null,
      epic: null,
      // pools: pools.filter(Boolean).map((pool) => pool.name),
    };
    const hero = Build.toBuffer(rec).toString('base64');
    window.location.href = "#" + hero;
  }

  function setPrimary(primary) {
    const rec = {
      archetype: { Archetype: archetype.name },
      primary: primary ? { PowersetName: primary.name } : null,
      secondary: secondary ? { PowersetName: secondary.name } : null,
      epic: epic ? { EpicName: epic.name } : null,
    };
    const hero = Build.toBuffer(rec).toString('base64');
    window.location.href = "#" + hero;
  }

  function setSecondary(secondary) {
    const rec = {
      archetype: { Archetype: archetype.name },
      primary: primary ? { PowersetName: primary.name } : null,
      secondary: secondary ? { PowersetName: secondary.name } : null,
      epic: epic ? { EpicName: epic.name } : null,
    };
    const hero = Build.toBuffer(rec).toString('base64');
    window.location.href = "#" + hero;
  }

  function setEpic(epic) {
    const rec = {
      archetype: { Archetype: archetype.name },
      primary: primary ? { PowersetName: primary.name } : null,
      secondary: secondary ? { PowersetName: secondary.name } : null,
      epic: epic ? { EpicName: epic.name } : null,
    };
    const hero = Build.toBuffer(rec).toString('base64');
    window.location.href = "#" + hero;
  }

  // BUG: when changing AT, reset all selections for pri/sec/epic
  // BUG: on picking a pri/sec use 1st/2nd power (and powerset itself)
  //      to filter out other powersets that conflict (eg, shield/katana)

  return (
    <>
      <Grid container spacing={2}>
        <Grid xs={12} sm={6} md={4} lg={3}>
          <Archetype 
            archetypes={city.archetypes}
            value={archetype}
            onChange={setArchetype}
          />
        </Grid>
        <Grid xs={12} sm={6} md={4} lg={3}>
          <PowerSet
            sets={archetype?.primaries}
            disabled={archetype === undefined}
            value={primary}
            onChange={setPrimary}
          />
        </Grid>
        <Grid xs={12} sm={6} md={4} lg={3}>
          <PowerSet
            sets={archetype?.secondaries}
            disabled={archetype === undefined}
            value={secondary}
            onChange={setSecondary}
          />
        </Grid>
        <Grid xs={12} sm={6} md={4} lg={3}>
          <PowerSet
            sets={archetype?.epics}
            disabled={archetype === undefined || archetype?.epics?.length == 0}
            value={epic}
            onChange={setEpic}
          />
        </Grid>
      </Grid>
    </>
  );
        /*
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

