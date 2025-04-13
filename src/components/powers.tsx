import Grid from "@mui/material/Unstable_Grid2";
import DropdownList from "react-widgets/DropdownList";
import { DragDropContext, Droppable, Draggable } from "@hello-pangea/dnd";

import { Hero, Slot } from "../models";
import { Power } from "../rules";

function renderPower({ item }: { item: Power }) {
  return (
    <span>
      {item.display_name} (available at level {item.available_level + 1})
    </span>
  );
}

interface PowersType {
  hero: Hero;
  setHero: any;
}

export default function Powers({ hero, setHero }: PowersType) {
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

  function Enhancement({ slot }: any) {
    return (
      <span className="enhancement-slot">
        {slot.enhancement}({slot.level})
      </span>
    );
  }

  function AddEnhancement({ power }: any) {
    return (
      <DropdownList
        data={[...hero.rules.boosts.values()]}
        filter="contains"
        onChange={(value) =>
          setHero({
            slots: [
              ...hero.slots.map((slot: Slot) => slot.serialize()),
              { power: power.name, enhancement: value ? 0 : 0, level: 0, relativeLevel: 0 },
            ],
          })
        }
        placeholder="Add enhancement..."
        textField="display_name"
        value={null}
      />
    );
  }

  function Power({ power, index }: any) {
    const slots = hero.slots.filter((slot: Slot) => slot.power === power);

    /* The power icon is useless because the name isn't accurate to Rylas' Icon pack. */

    return (
      <Draggable draggableId={power.name} index={index}>
        {(provided) => (
          <div
            className="power-container"
            ref={provided.innerRef}
            {...provided.draggableProps}
            {...provided.dragHandleProps}
          >
            <Grid container spacing={2}>
              <Grid xs={4}>
                <div className="power-name-container">
                  <img src={`/atlas/powers/${power.icon}`} width={40} height={40} alt={""} />
                  <div className="power-name">{power.display_name}</div>
                </div>
              </Grid>
              <Grid xs={7}>
                <div className="enhancement-container">
                  {slots.map((slot, index) => (
                    <Enhancement slot={slot} key={index} />
                  ))}
                  {slots.length < 6 ? <AddEnhancement power={power} /> : null}
                </div>
              </Grid>
              <Grid xs={1}>
                <button
                  className="remove-power-btn"
                  onClick={() => setHero({ powers: hero.powers.toSpliced(index, 1).map((p) => p.name) })}
                >
                  ❌
                </button>
              </Grid>
            </Grid>
          </div>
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

    const reordered = reorder(hero.powers, result.source.index, result.destination.index);
    setHero({ powers: reordered.map((value: Power) => value.name) });
  }

  return (
    hero.powers && (
      <>
        <DragDropContext onDragEnd={onDragEnd}>
          <Droppable droppableId="list">
            {(provided) => (
              <div ref={provided.innerRef} {...provided.droppableProps}>
                {hero.powers.map((power: Power, index: number) => (
                  <Power power={power} index={index} key={power.name} />
                ))}
                {provided.placeholder}
              </div>
            )}
          </Droppable>
        </DragDropContext>
        {hero.availablePowers && (
          <Grid container spacing={2}>
            <Grid xs={12}>
              <DropdownList
                // filter me for pick's config...
                data={hero.availablePowers}
                filter="contains"
                onChange={(value) => setHero({ powers: [...hero.powers, value].map((p) => p.name) })}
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
