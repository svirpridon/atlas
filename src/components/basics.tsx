import Grid from "@mui/material/Grid";
import DropdownList from "react-widgets/DropdownList";
import Multiselect from "react-widgets/Multiselect";

import { Hero } from "../models";
import { Archetype, PowerSet } from "../rules";

function renderArchetype({ item }: { item: Archetype }) {
  // The image should just be inlined into Archetype and used from there
  // at least at the point we aren't loading json but instead transpiling
  // the json to a class tree describing the city-of-heroes server
  return (
    <div className="archetype">
      <img src={`/atlas/archetype/${item.icon}`} width={40} height={40} alt={""} />
      {item.display_name}
    </div>
  );
}

function renderPowersetGroup({ group }: { group: string }) {
  return <span>{group} Powerset</span>;
}

function renderPowersetItem({ item }: { item: PowerSet }) {
  return <span>{item.display_name}</span>;
}

interface BasicsType {
  hero: Hero;
  setHero: any;
}

export default function Basics({ hero, setHero }: BasicsType) {
  return (
    <>
      <Grid container spacing={2}>
        <Grid size={{ xs: 12, sm: 6 }}>
          <input onChange={(e) => setHero({ name: e.target.value })} maxLength={20} value={hero.name} />
        </Grid>
        <Grid size={{ xs: 12, sm: 6 }}>
          <DropdownList
            data={hero.availableArchetypes}
            filter="contains"
            onChange={(value: Archetype) => setHero({ archetype: value.name })}
            placeholder="Archetype"
            renderListItem={renderArchetype}
            renderValue={renderArchetype}
            textField="display_name"
            value={hero.archetype}
          />
        </Grid>
        <Grid size={12}>
          <Multiselect
            data={hero.availablePowerSets}
            filter="contains"
            groupBy="category"
            onChange={(value: Array<PowerSet>) => setHero({ powersets: value.map((e) => e.name) })}
            placeholder="Choose Powersets..."
            renderListGroup={renderPowersetGroup}
            renderListItem={renderPowersetItem}
            showSelectedItemsInList
            textField="display_name"
            value={hero.powersets}
          />
        </Grid>
      </Grid>
    </>
  );
}
