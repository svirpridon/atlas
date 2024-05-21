import Multiselect from "react-widgets/Multiselect";

import { PowerSet } from "../models/city.ts";

function group({ group }: { group: string }) {
  return <span>{group} Powerset</span>;
}

function powerset({ item }: { item: PowerSet }) {
  return <span>{item.display_name}</span>;
}

interface IonChange {
  (value: PowerSet[], dataItem: any): void;
}

interface IPowerSets {
  available: PowerSet[];
  selected: PowerSet[];
  onChange: IonChange;
}

export default function PowerSets({
  available,
  selected,
  onChange,
}: IPowerSets) {
  return (
    <Multiselect
      data={available}
      filter="contains"
      groupBy="category"
      onChange={onChange}
      placeholder="Choose Powersets..."
      renderListGroup={group}
      renderListItem={powerset}
      showSelectedItemsInList
      textField="display_name"
      value={selected}
    />
  );
}
