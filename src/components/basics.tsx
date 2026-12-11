import DropdownList from "react-widgets/DropdownList";
import Multiselect from "react-widgets/Multiselect";

import { Hero } from "../models";
import { Archetype, PowerSet } from "../rules";
import { SetIcon, setColor } from "./powersets.tsx";

function renderArchetype({ item }: { item: Archetype }) {
  // The image should just be inlined into Archetype and used from there
  // at least at the point we aren't loading json but instead transpiling
  // the json to a class tree describing the city-of-heroes server
  return (
    <div className="archetype">
      <img src={`/atlas/archetype/${item.icon}`} width={24} height={24} alt={""} />
      {item.display_name}
    </div>
  );
}

// Categories have colors of their own (the menu's headings, the bar on each tag); each
// powerset is drawn with its iconic power's icon and color (see powersets.tsx).
const categoryOrder = ["Primary", "Secondary", "Epic", "Pool"];

function renderPowersetGroup({ group }: { group: string }) {
  return <span className={`powerset-group ${group.toLowerCase()}`}>{group} Powersets</span>;
}

function renderPowersetItem({ item }: { item: PowerSet }) {
  return (
    <span className="powerset-item">
      <SetIcon set={item} />
      {item.display_name}
    </span>
  );
}

function renderPowersetTag({ item }: { item: PowerSet }) {
  return (
    <span className={`powerset-tag ${item.category.toLowerCase()}`} style={{ background: setColor(item) }}>
      <SetIcon set={item} />
      {item.display_name}
    </span>
  );
}

function powersetPrompt(hero: Hero): string {
  if (!hero.archetype) {
    return "Choose an archetype first";
  }
  return hero.primary && hero.secondary ? "Add epic or pool powersets..." : "Choose primary and secondary powersets...";
}

// By category, then name. Until a primary and a secondary are picked, offer only those;
// epics and pools come after.
function offeredPowerSets(hero: Hero): Array<PowerSet> {
  const ready = hero.primary && hero.secondary;
  return hero.availablePowerSets
    .filter((set) => ready || set.category === "Primary" || set.category === "Secondary")
    .sort(
      (a, b) =>
        categoryOrder.indexOf(a.category) - categoryOrder.indexOf(b.category) ||
        a.display_name.localeCompare(b.display_name),
    );
}

interface BasicsType {
  hero: Hero;
  setHero: any;
}

export default function Basics({ hero, setHero }: BasicsType) {
  return (
    <div className="basics">
      <div className="basics-row">
        <input
          className="hero-name"
          onChange={(e) => setHero({ name: e.target.value })}
          maxLength={20}
          placeholder="Name"
          value={hero.name}
        />
        <DropdownList
          className="archetype-picker"
          data={hero.availableArchetypes}
          filter="contains"
          onChange={(value: Archetype) => setHero({ archetype: value.name })}
          placeholder="Archetype"
          renderListItem={renderArchetype}
          renderValue={renderArchetype}
          textField="display_name"
          value={hero.archetype}
        />
      </div>
      <Multiselect
        data={offeredPowerSets(hero)}
        filter="contains"
        groupBy={(set: PowerSet) => set.category}
        onChange={(value: Array<PowerSet>) => setHero({ powersets: value.map((e) => e.name) })}
        disabled={!hero.archetype}
        placeholder={powersetPrompt(hero)}
        renderListGroup={renderPowersetGroup}
        renderListItem={renderPowersetItem}
        renderTagValue={renderPowersetTag}
        showSelectedItemsInList
        textField="display_name"
        value={hero.powersets}
      />
    </div>
  );
}
