import DropdownList from "react-widgets/DropdownList";

function display({item}) {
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

export default function Archetype({ archetypes, value, onChange }) {
  return (
    <DropdownList
      data={archetypes}
      value={value}
      onChange={onChange}
      renderListItem={display}
      renderValue={display}
      placeholder="Select AT..."
      textField="display_name"
      filter="contains"
    />
  );
}
