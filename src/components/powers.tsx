import { useLayoutEffect, useRef, useState } from "react";
import DropdownList from "react-widgets/DropdownList";
import { DragDropContext, Droppable, Draggable, DropResult } from "@hello-pangea/dnd";

import { Hero, Slot } from "../models";
import { Power } from "../rules";
import EnhancementPicker, { EnhancementIcon, MAX_SLOTS } from "./enhancements.tsx";

function renderPower({ item }: { item: Power }) {
  return (
    <span>
      {item.display_name} <span className="power-level">({item.available_level + 1})</span>
    </span>
  );
}

// Whether a popup anchored at `el` should open upward: true once the anchor is in
// the bottom quarter of the viewport.
function shouldDropUp(el: HTMLElement | null): boolean {
  return !!el && el.getBoundingClientRect().top > window.innerHeight * 0.75;
}

interface PowersType {
  hero: Hero;
  setHero: any;
}

function Enhancement({ slot, onClick }: { slot: Slot; onClick: () => void }) {
  return (
    <button className="enhancement-slot" title={`${slot.enhancement?.display_name} (${slot.level})`} onClick={onClick}>
      {slot.enhancement && <EnhancementIcon enhancement={slot.enhancement} size={20} />}
    </button>
  );
}

function PowerRow({
  hero,
  setHero,
  power,
  index,
  onEdit,
}: PowersType & { power: Power; index: number; onEdit: () => void }) {
  const slots = hero.slotsFor(power);

  return (
    <Draggable draggableId={power.name} index={index}>
      {(provided) => (
        <div className="power-row" ref={provided.innerRef} {...provided.draggableProps} {...provided.dragHandleProps}>
          <div className="power-bar">
            <img className="power-icon" src={`/atlas/powers/${power.icon}`} width={24} height={24} alt="" />
            <span className="power-name">{power.display_name}</span>
            <span className="enhancement-container">
              {slots.map((slot, i) => (
                <Enhancement slot={slot} key={i} onClick={onEdit} />
              ))}
              {slots.length < MAX_SLOTS ? (
                <button className="enhancement-slot empty" title="Add enhancements" onClick={onEdit}>
                  +
                </button>
              ) : null}
            </span>
            <button
              className="remove-power-btn"
              title="Remove power"
              onClick={() => setHero({ powers: hero.powers.toSpliced(index, 1).map((p) => p.name) })}
            >
              ×
            </button>
          </div>
        </div>
      )}
    </Draggable>
  );
}

function AddPower({ hero, setHero }: PowersType) {
  const [open, setOpen] = useState(false);
  const [dropUp, setDropUp] = useState(false);
  const anchor = useRef<HTMLDivElement>(null);

  return (
    <div className="add-power" ref={anchor}>
      <DropdownList
        open={open}
        dropUp={dropUp}
        onToggle={(isOpen: boolean) => {
          if (isOpen) setDropUp(shouldDropUp(anchor.current));
          setOpen(isOpen);
        }}
        data={hero.availablePowers}
        filter="contains"
        onChange={(value) => setHero({ powers: [...hero.powers, value].map((p) => p.name) })}
        placeholder="Add power..."
        renderListItem={renderPower}
        textField="display_name"
        value={null}
      />
    </div>
  );
}

export default function Powers({ hero, setHero }: PowersType) {
  // The power whose enhancements are being edited, by name.
  const [editing, setEditing] = useState<string | null>(null);
  const editingPower = hero.powers.find((power) => power.name === editing);
  const [sortStat, setSortStat] = useState("");

  // Every power bar uses the width of the longest name, so names never wrap or
  // get cut off and the slots line up in one column.
  const list = useRef<HTMLDivElement>(null);
  const [nameWidth, setNameWidth] = useState(0);
  useLayoutEffect(() => {
    const measure = () => {
      const names = list.current?.querySelectorAll<HTMLElement>(".power-name") ?? [];
      setNameWidth(Math.max(0, ...Array.from(names, (el) => el.scrollWidth)));
    };
    measure();
    document.fonts.ready.then(measure);
  }, [hero.powers]);

  function onDragEnd(result: DropResult): void {
    if (!result.destination || result.destination.index === result.source.index) {
      return;
    }
    const reordered = Array.from(hero.powers);
    const [removed] = reordered.splice(result.source.index, 1);
    reordered.splice(result.destination.index, 0, removed);
    setHero({ powers: reordered.map((value: Power) => value.name) });
  }

  return (
    <div className="powers" ref={list} style={{ "--name-width": `${nameWidth}px` } as React.CSSProperties}>
      <DragDropContext onDragEnd={onDragEnd}>
        <Droppable droppableId="list">
          {(provided) => (
            <div ref={provided.innerRef} {...provided.droppableProps}>
              {hero.powers.map((power: Power, index: number) => (
                <PowerRow
                  hero={hero}
                  setHero={setHero}
                  power={power}
                  index={index}
                  key={power.name}
                  onEdit={() => setEditing(power.name)}
                />
              ))}
              {provided.placeholder}
            </div>
          )}
        </Droppable>
      </DragDropContext>
      {hero.availablePowers.length > 0 && <AddPower hero={hero} setHero={setHero} />}
      {editingPower && (
        <EnhancementPicker
          key={editingPower.name}
          hero={hero}
          setHero={setHero}
          power={editingPower}
          onClose={() => setEditing(null)}
          sortStat={sortStat}
          setSortStat={setSortStat}
        />
      )}
    </div>
  );
}
