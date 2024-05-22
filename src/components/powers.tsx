import Grid from "@mui/material/Unstable_Grid2";
import DropdownList from "react-widgets/DropdownList";
import { DragDropContext, Droppable, Draggable } from "@hello-pangea/dnd";

import { Power } from "../rules/ruleset.ts";

interface IPowers {
  powers: Array<Power>;
  powers_selected: Power[];
  setHero: any;
}

function renderPower({ item }: { item: Power }) {
  return (
    <span>
      {item.display_name} (available at level {item.available_level + 1})
    </span>
  );
}

export default function Powers({ powers, powers_selected, setHero }: IPowers) {
  // Powers should render the currently selected powers
  //   Each one exists to hang slots on
  //   And have a "delete" button
  //   May need to have dead space added to show "hey you need something here"
  // Then at the end, the "add a new power" controls.
  //   You can of course add too many powers and that's cool
  //   We should post an error saying, "hey this build is busted
  //     but its cool man you do you.

  const reorder = (list: Array<Power>, startIndex: number, endIndex: number): Array<Power> => {
    const result = Array.from(list);
    const [removed] = result.splice(startIndex, 1);
    result.splice(endIndex, 0, removed);

    return result;
  };

  function Power({ power, index }: any) {
    return (
      <Draggable draggableId={power.name} index={index}>
        {(provided) => (
          <Grid
            container
            spacing={2}
            ref={provided.innerRef}
            {...provided.draggableProps}
            {...provided.dragHandleProps}
          >
            <Grid xs={11}>
              Index {index}: {power.display_name}
            </Grid>
            <Grid xs={1}>
              <button onClick={() => setHero({ powers: powers_selected.toSpliced(index, 1).map((p) => p.name) })}>
                ❌
              </button>
            </Grid>
          </Grid>
        )}
      </Draggable>
    );
  }

  function onDragEnd(result: any): void {
    if (!result.destination) {
      return;
    }

    if (result.destination.index === result.source.index) {
      return;
    }

    const reordered = reorder(powers_selected, result.source.index, result.destination.index);
    setHero({ powers: reordered.map((value: Power) => value.name) });
  }

  return (
    powers_selected && (
      <>
        <DragDropContext onDragEnd={onDragEnd}>
          <Droppable droppableId="list">
            {(provided) => (
              <div ref={provided.innerRef} {...provided.droppableProps}>
                {powers_selected.map((power: Power, index: number) => (
                  <Power power={power} index={index} key={power.name} />
                ))}
                {provided.placeholder}
              </div>
            )}
          </Droppable>
        </DragDropContext>
        {powers && (
          <Grid container spacing={2}>
            <Grid xs={12}>
              <DropdownList
                // filter me for pick's config...
                data={powers}
                filter="contains"
                onChange={(value) => setHero({ powers: [...powers_selected, value].map((p) => p.name) })}
                placeholder="Add power to build..."
                renderListItem={renderPower}
                renderValue={renderPower}
                textField="display_name"
                value={null}
              />
            </Grid>
          </Grid>
        )}
      </>
    )
  );
}
