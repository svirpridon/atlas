import { useState } from "react";

import Grid from "@mui/material/Unstable_Grid2";

import data from "./data.json";

import Archetype from "./components/archetype.tsx";
import PowerSet from "./components/powerset.tsx";

import { Build } from "./serde/Build.tsx";

// References:
// * https://pierrehedkvist.com/posts/react-state-url
// * https://www.scottantipa.com/store-app-state-in-urls
//
// Libraries I picked:
// * import avro from "avro-js"; // to eliminate keys and handle schema revs
// * import pako from "pako"; // for compression
// * btoa() and atob() do base64 encode
//
// City of Heroes validation rules
// * https://homecoming.wiki/wiki/Leveling_Chart
// * https://homecoming.wiki/wiki/Enhancements
// * https://homecoming.wiki/wiki/Enhancement_Diversification

export default function Hero() {
  const [at, setAt] = useState();
  const [pri, setPri] = useState();
  const [sec, setSec] = useState();
  const [epic, setEpic] = useState();
  const [pools, setPools] = useState(Array(4).fill(null));
  const [powers, setPowers] = useState(Array(24).fill(null));

  const rec = {
    archetype: at ? { Archetype: at.name } : null,
    primary: pri ? { PowersetName: pri.name } : null,
    secondary: sec ? { PowersetName: sec.name } : null,
    epic: epic ? { EpicName: epic.name } : null,
    pools: pools.filter(Boolean).map((pool) => pool.name),
  };
  const hero = Build.toBuffer(rec).toString('base64');

  /*
  var available = [];
  if (pri) { available = available.concat(pri.available); }
  if (sec) { available = available.concat(sec.available); }
  if (epic) { available = available.concat(epic.available); }
  pools.forEach((pool) => { if (pool) { available = available.concat(pool.available); } });
  /* */

  return (
    <>
      <Grid container spacing={2}>
        <Grid xs={12} sm={6} md={4} lg={3}>
          <Archetype 
            archetypes={data.archetypes}
            value={at}
            onChange={(value) => setAt(value)}
          />
        </Grid>
        <Grid xs={12} sm={6} md={4} lg={3}>
          <PowerSet
            sets={at?.primaries}
            disabled={at === undefined}
            value={pri}
            onChange={(value) => setPri(value)}
          />
        </Grid>
        <Grid xs={12} sm={6} md={4} lg={3}>
          <PowerSet
            sets={at?.secondaries}
            disabled={at === undefined}
            value={sec}
            onChange={(value) => setSec(value)}
          />
        </Grid>
        <Grid xs={12} sm={6} md={4} lg={3}>
          <PowerSet
            sets={at?.epics}
            disabled={at === undefined || at.epics.length == 0}
            value={epic}
            onChange={(value) => setEpic(value)}
          />
        </Grid>
        { 
          pools.map(
            (pool, idx: number) => (
              <Grid xs={12} sm={6} md={4} lg={3} key={idx}>
                <PowerSet
                  sets={at?.pools}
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
}

