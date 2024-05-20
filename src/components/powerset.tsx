import Multiselect from "react-widgets/Multiselect";

function group({ group }) {
  return (<span>{group} Powerset</span>);
}

function powerset({item}) {
  return (<span>{item.display_name}</span>);
}

export default function PowerSets({ available, selected, disabled, onChange }) {
  return (
    <Multiselect
      data={available}
      disabled={disabled}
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
