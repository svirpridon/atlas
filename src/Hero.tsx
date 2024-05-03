import { useState } from "react";
import DropdownList from "react-widgets/DropdownList";

import Grid from "@mui/material/Unstable_Grid2";

import data from "./data.json";
import Archetype from "./Archetype.tsx";

// References:
// * https://pierrehedkvist.com/posts/react-state-url
// * https://www.scottantipa.com/store-app-state-in-urls
//
// Libraries I picked:
// * import avro from "avro-js"; // to eliminate keys and handle schema revs
// * import pako from "pako"; // for compression
// * btoa() and atob() do base64 encode

function powerset({item}) {
  return (<span>{item.display_name}</span>);
}

function PowerSet({ sets, disabled, value, onChange }) {
  return (
    <DropdownList
      disabled={disabled}
      data={sets}
      value={value}
      onChange={onChange}
      renderListItem={powerset}
      renderValue={powerset}
      placeholder="Select Powerset..."
      textField="display_name"
      filter="contains"
    />
  );
}

export default function Hero() {
  const [at, setAt] = useState();
  const [pri, setPri] = useState();
  const [sec, setSec] = useState();
  const [epic, setEpic] = useState();
  const [pools, setPools] = useState(Array(4).fill(null));

  return (
    <>
      <Grid container spacing={2}>
        <Grid xs={12} sm={6}>
          <Archetype 
            archetypes={data.archetypes}
            value={at}
            onChange={(value) => setAt(value)}
          />
        </Grid>
        <Grid xs={12} sm={6}>
          <PowerSet
            sets={at?.primaries}
            disabled={at === undefined}
            value={pri}
            onChange={(value) => setPri(value)}
          />
        </Grid>
        <Grid xs={12} sm={6}>
          <PowerSet
            sets={at?.secondaries}
            disabled={at === undefined}
            value={sec}
            onChange={(value) => setSec(value)}
          />
        </Grid>
        <Grid xs={12} sm={6}>
          <PowerSet
            sets={at?.epics}
            disabled={at === undefined}
            value={epic}
            onChange={(value) => setEpic(value)}
          />
        </Grid>
      </Grid>
      <Grid container spacing={2}>
        { 
          pools.map(
            (pool, idx: number) => (
              <Grid xs={12} sm={6}>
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
    </>
  );
}

