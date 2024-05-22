import Grid from "@mui/material/Unstable_Grid2";
import DropdownList from "react-widgets/DropdownList";
import Multiselect from "react-widgets/Multiselect";

import { Archetype, PowerSet } from "../rules/ruleset.ts";

function renderArchetype({ item }: { item: Archetype }) {
  // The image should just be inlined into Archetype and used from there
  // at least at the point we aren't loading json but instead transpiling
  // the json to a class tree describing the city-of-heroes server
  return (
    <span>
      <img src={`/atlas/archetype/${item.icon}`} width={24} height={24} alt={""} />
      {item.display_name}
    </span>
  );
}

function renderPowersetGroup({ group }: { group: string }) {
  return <span>{group} Powerset</span>;
}

function renderPowersetItem({ item }: { item: PowerSet }) {
  return <span>{item.display_name}</span>;
}

interface IBasics {
  archetypes: Array<Archetype>;
  archetype_selected: Archetype | null;
  powersets: Array<PowerSet>;
  powersets_selected: Array<PowerSet>;
  setHero: any;
}

export default function Basics({ archetypes, archetype_selected, powersets, powersets_selected, setHero }: IBasics) {
  return (
    <>
      <Grid container spacing={2}>
        <Grid xs={12} sm={5} md={3} lg={3} xl={2}>
          <DropdownList
            data={archetypes}
            value={archetype_selected}
            onChange={(value: Archetype) => setHero({ archetype: value.name })}
            renderListItem={renderArchetype}
            renderValue={renderArchetype}
            placeholder="Archetype"
            textField="display_name"
            filter="contains"
          />
        </Grid>
        <Grid xs={12} sm={7} md={9} lg={9} xl={10}>
          <Multiselect
            data={powersets}
            filter="contains"
            groupBy="category"
            onChange={(value: Array<PowerSet>) => setHero({ powersets: value.map((e) => e.name) })}
            placeholder="Choose Powersets..."
            renderListGroup={renderPowersetGroup}
            renderListItem={renderPowersetItem}
            showSelectedItemsInList
            textField="display_name"
            value={powersets_selected}
          />
        </Grid>
      </Grid>
    </>
  );
}
