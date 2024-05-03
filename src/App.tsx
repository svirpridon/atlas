import { DropdownList } from 'react-widgets';

import data from "./data.json";

const Archetype = (props) => {
  let ArchetypeItem = ({ item }) => {
    return (
      <span>
        <img src={data.archetypes[item].icon} />
        {data.archetypes[item].name}
      </span>
    );
  };

  const selected = (props.match && props.match.params && props.match.params.archetype);
  return (
    <DropdownList
      data={data.archetypes.flatMap((at: str) => (at.display_name))}
      defaultValue={selected}
      itemComponent={ArchetypeItem}
      onChange={(at) => props.history.push(`/${at}`)}
      placeholder="Select AT..."
      valueComponent={ArchetypeItem}
    />
  );
}

    /*
const Powerset = (props) => {
  let PowerItem = ({ item }) => {
    return (
      <span><img src={item.icon} />{item.name}</span>
    );
  };

  return (
    <DropdownList
      data={Array.from(props.powers)}
      defaultValue={props.selected}
      disabled={props.conflicts}
      itemComponent={PowerItem}
      onChange={props.onChange}
      placeholder={props.placeholder}
      valueComponent={PowerItem}
    />
  );
}

class Sets extends React.Component {
  constructor(props) {
    super(props);
    this.state = {
      at: props.match.params.archetype,
      primary: props.match.params.primary || null,
      secondary: props.match.params.secondary || null,
    }
  }

  handleChanged(powerset, selected) {
    const state = {...this.state};
    state[powerset] = selected;
    this.setState(state);
    if (state.primary && state.secondary) {
      this.props.history.push(`/${state.at}/${state.primary}/${state.secondary}`);
    }
  }

  render() {
    const { at, primary, secondary } = this.state;
    const archetype = data.archetypes[at];
    const { primaries, secondaries } = archetype;
    let conflicts = [];
    console.log(primary);
    console.log(secondary);
    for (var [pri, sec] of data.conflicts) {
      if (primary && primary.name === pri.name) {
        conflicts.push(sec);
      } else if (secondary && secondary.name === sec.name) {
        conflicts.push(pri);
      }
    }
    console.log(conflicts);

    return (
      <div>
        <Archetype match={this.props.match} history={this.props.history} />
        <Powerset
          conflicts={conflicts}
          onChange={(selected) => this.handleChanged("primary", selected)}
          placeholder="Select primary..."
          powers={primaries}
          selected={primary}
        />
        <Powerset
          conflicts={conflicts}
          onChange={(selected) => this.handleChanged("secondary", selected)} 
          placeholder="Select secondary..."
          powers={secondaries}
          selected={secondary}
        />
      </div>
    );
  }
}

const Powers = (props) => {
  console.log(props);
  return (
    <React.Fragment>
      <Sets match={props.match} history={props.history} />
      Powers
    </React.Fragment>
  );
}
/* */
