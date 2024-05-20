import DropdownList from "react-widgets/DropdownList";

import { Archetype } from "../models/city.ts";


function display({ item }: { item: Archetype }) {
  if (item.name === undefined) {
    return (<span>{item.display_name}</span>);
  } else {
    return (
      <span>
        <img
          src={`https://cod.uberguy.net/assets/ats/${item.name}.png`}
          width={24}
          height={24}
        />
        {item.display_name}
      </span>
    );
  }
}

interface IonChange {
  (value: Archetype, dataItem: any): void;
}

interface IArchetypeDropdown {
  archetypes: Archetype[];
  value: Archetype | null;
  onChange: IonChange;
}

export default function ArchetypeDropdown({ archetypes, value, onChange }: IArchetypeDropdown) {
  return (
    <DropdownList
      data={archetypes}
      value={value}
      onChange={onChange}
      renderListItem={display}
      renderValue={display}
      placeholder="Archetype"
      textField="display_name"
      filter="contains"
    />
  );
}
