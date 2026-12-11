import { useEffect, useLayoutEffect, useRef, useState } from "react";
import DropdownList, { DropdownHandle } from "react-widgets/DropdownList";
import { DragDropContext, Droppable, Draggable, DropResult } from "@hello-pangea/dnd";

import { Hero, Slot } from "../models";
import { Power } from "../rules";
import EnhancementPicker, { EnhancementIcon, MAX_SLOTS } from "./enhancements.tsx";
import { SetIcon, setColor } from "./powersets.tsx";

function renderPower({ item }: { item: Power }) {
  return (
    <span className="power-option">
      <img src={`/atlas/powers/${item.icon}`} width={22} height={22} alt="" />
      {item.display_name} <span className="power-level">({item.available_level + 1})</span>
    </span>
  );
}

// Power menus group their options by powerset, each under a header in the set's style.
function powerMenuGroups(hero: Hero) {
  const setOf = new Map(hero.powersets.flatMap((set) => set._powers.map((power) => [power, set] as const)));
  return {
    groupBy: (power: Power) => setOf.get(power)?.display_name ?? "",
    renderListGroup: ({ group }: { group: string }) => {
      const set = hero.powersets.find((s) => s.display_name === group);
      return set ? (
        <span className="power-group" style={{ background: setColor(set) }}>
          <SetIcon set={set} />
          {group}
        </span>
      ) : (
        group
      );
    },
  };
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
      {slot.enhancement && <EnhancementIcon enhancement={slot.enhancement} size={24} />}
    </button>
  );
}

// Whether the power at pick `from` can move to pick `to`, swapping with whatever is there:
// each power has to stay at or above its own level.
function canMove(hero: Hero, from: number, to: number): boolean {
  const moving = hero.picks[from];
  const displaced = hero.picks[to];
  if (!moving) {
    return false;
  }
  return hero.canPick(moving, to) && (!displaced || hero.canPick(displaced, from));
}

function PowerBar({
  hero,
  setHero,
  power,
  pick,
  onEdit,
}: PowersType & { power: Power; pick: number; onEdit: () => void }) {
  const slots = hero.slotsFor(power);
  // Builds from before picks had levels can hold a power below its level.
  const tooEarly = !hero.canPick(power, pick);
  return (
    <div
      className={`power-bar ${tooEarly ? "too-early" : ""}`}
      title={tooEarly ? `${power.display_name} isn't available until level ${power.available_level + 1}` : undefined}
    >
      <img className="power-icon" src={`/atlas/powers/${power.icon}`} width={30} height={30} alt="" />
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
        onClick={() => setHero({ powers: hero.pickNames(hero.picks.with(pick, null)) })}
      >
        ×
      </button>
    </div>
  );
}

// An empty pick, the same size as a power bar. Clicking it opens a menu of the powers
// that can go there.
function EmptyPick({ hero, setHero, pick }: PowersType & { pick: number }) {
  const [open, setOpen] = useState(false);
  const [dropUp, setDropUp] = useState(false);
  const anchor = useRef<HTMLDivElement>(null);
  const menu = useRef<DropdownHandle>(null);
  useEffect(() => {
    if (open) menu.current?.focus();
  }, [open]);
  const choices = hero.choicesFor(pick);

  if (open) {
    return (
      <div className="pick-chooser" ref={anchor}>
        <DropdownList
          ref={menu}
          open
          dropUp={dropUp}
          onToggle={(isOpen: boolean) => !isOpen && setOpen(false)}
          data={choices}
          filter="contains"
          onChange={(value: Power) => {
            setOpen(false);
            setHero({ powers: hero.pickNames(hero.picks.with(pick, value)) });
          }}
          placeholder={`Level ${hero.rules.power_levels[pick]} power...`}
          renderListItem={renderPower}
          {...powerMenuGroups(hero)}
          textField="display_name"
          value={null}
        />
      </div>
    );
  }
  return (
    <div ref={anchor}>
      <button
        className="power-bar empty-pick"
        disabled={choices.length === 0}
        onClick={() => {
          setDropUp(shouldDropUp(anchor.current));
          setOpen(true);
        }}
      >
        <span className="power-icon" />
        <span className="power-name">{choices.length ? "Choose a power" : ""}</span>
        <span className="enhancement-container" />
        <span className="remove-power-btn" style={{ visibility: "hidden" }}>
          ×
        </span>
      </button>
    </div>
  );
}

// One power pick: its level and the power taken there (or an empty bar). Each pick is
// its own drop target, disabled while dragging a power that can't go there.
function PickRow({
  hero,
  setHero,
  pick,
  dragging,
  onEdit,
}: PowersType & { pick: number; dragging: number | null; onEdit: (power: Power) => void }) {
  const power = hero.picks[pick];
  const blocked = dragging !== null && dragging !== pick && !canMove(hero, dragging, pick);
  return (
    <Droppable droppableId={`${pick}`} isDropDisabled={blocked}>
      {(provided, snapshot) => (
        <div
          className={`pick ${blocked ? "blocked" : ""} ${snapshot.isDraggingOver ? "over" : ""}`}
          ref={provided.innerRef}
          {...provided.droppableProps}
        >
          <span className="pick-level">{hero.rules.power_levels[pick]}</span>
          {power ? (
            <Draggable draggableId={power.name} index={0}>
              {(drag) => (
                <div className="power-row" ref={drag.innerRef} {...drag.draggableProps} {...drag.dragHandleProps}>
                  <PowerBar hero={hero} setHero={setHero} power={power} pick={pick} onEdit={() => onEdit(power)} />
                </div>
              )}
            </Draggable>
          ) : (
            <EmptyPick hero={hero} setHero={setHero} pick={pick} />
          )}
          {/* The library's placeholder would grow the target pick while dragging over it. */}
          <div className="pick-placeholder">{provided.placeholder}</div>
        </div>
      )}
    </Droppable>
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
        onChange={(value: Power) => {
          // The first empty pick at or above the power's level.
          const pick = hero.firstFreePick(value);
          if (pick >= 0) {
            setHero({ powers: hero.pickNames(hero.picks.with(pick, value)) });
          }
        }}
        placeholder="Bulk add powers..."
        renderListItem={renderPower}
        {...powerMenuGroups(hero)}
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

  // The pick being dragged from, so other picks can refuse a power that can't go there.
  const [dragging, setDragging] = useState<number | null>(null);

  function onDragEnd(result: DropResult): void {
    setDragging(null);
    const from = Number(result.source.droppableId);
    const to = result.destination ? Number(result.destination.droppableId) : from;
    if (from === to || !canMove(hero, from, to)) {
      return;
    }
    const picks = hero.picks.with(from, hero.picks[to]).with(to, hero.picks[from]);
    setHero({ powers: hero.pickNames(picks) });
  }

  return (
    <div className="powers" ref={list} style={{ "--name-width": `${nameWidth}px` } as React.CSSProperties}>
      {/* Gone once every pick has a power (or nothing more can be added). */}
      {hero.picks.includes(null) && hero.availablePowers.length > 0 && <AddPower hero={hero} setHero={setHero} />}
      <DragDropContext onDragStart={(start) => setDragging(Number(start.source.droppableId))} onDragEnd={onDragEnd}>
        {hero.picks.map((_, pick) => (
          <PickRow
            key={pick}
            hero={hero}
            setHero={setHero}
            pick={pick}
            dragging={dragging}
            onEdit={(power) => setEditing(power.name)}
          />
        ))}
      </DragDropContext>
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
