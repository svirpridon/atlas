import DropdownList from "react-widgets/DropdownList";

function powerset({item}) {
  return (<span>{item.display_name}</span>);
}

export default function PowerSet({ sets, value, onChange }) {
  return (
    <DropdownList
      disabled={sets.length == 0}
      data={sets}
      value={value || null}
      onChange={onChange}
      renderListItem={powerset}
      renderValue={powerset}
      placeholder="Select Powerset..."
      textField="display_name"
      filter="contains"
    />
  );
}
