import { useEffect, useLayoutEffect, useRef, useState } from "react";
import DropdownList, { DropdownHandle } from "react-widgets/DropdownList";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";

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

// How many empty sockets a power bar shows after its slots.
const GHOST_SLOTS = 3;

function Enhancement({ slot, onClick }: { slot: Slot; onClick: () => void }) {
  return (
    <button className="enhancement-slot" title={`${slot.enhancement?.display_name} (${slot.level})`} onClick={onClick}>
      {slot.enhancement && <EnhancementIcon enhancement={slot.enhancement} size={24} />}
    </button>
  );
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
        {/* Empty sockets trailing off after the slotted ones, to invite adding more. */}
        {Array.from({ length: Math.min(GHOST_SLOTS, MAX_SLOTS - slots.length) }, (_, i) => (
          <button
            key={`ghost${i}`}
            className={`enhancement-slot empty ghost-${i}`}
            title="Add enhancements"
            onClick={onEdit}
          >
            {i === 0 ? "+" : ""}
          </button>
        ))}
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

// One power pick: its level and the power shown there (or an empty bar). Every pick is a
// drop target, disabled while dragging a power that can't go there, and a filled pick
// can be dragged. While dragging, picks show where powers would end up; `landing` marks
// the pick the dragged power would land in.
function PickRow({
  hero,
  setHero,
  pick,
  power,
  landing,
  blocked,
  onEdit,
}: PowersType & {
  pick: number;
  power: Power | null;
  landing: boolean;
  blocked: boolean;
  onEdit: (power: Power) => void;
}) {
  const { setNodeRef: dropRef } = useDroppable({ id: pick, disabled: blocked });
  const { setNodeRef: dragRef, listeners, attributes } = useDraggable({ id: pick, disabled: !hero.picks[pick] });
  return (
    <div className={`pick ${blocked ? "blocked" : ""}`} ref={dropRef}>
      <span className="pick-level">{hero.rules.power_levels[pick]}</span>
      {power ? (
        <div className={`power-row ${landing ? "landing" : ""}`} ref={dragRef} {...listeners} {...attributes}>
          <PowerBar hero={hero} setHero={setHero} power={power} pick={pick} onEdit={() => onEdit(power)} />
        </div>
      ) : (
        <EmptyPick hero={hero} setHero={setHero} pick={pick} />
      )}
    </div>
  );
}

// A sidebar listing every power that can still be added, grouped by powerset. Clicking one
// puts it in the first free pick at or above its level; the list stays open for more.
function BulkAdd({ hero, setHero, onClose }: PowersType & { onClose: () => void }) {
  const [filter, setFilter] = useState("");
  const available = new Set(hero.availablePowers);
  const match = filter.trim().toLowerCase();
  const groups = hero.powersets
    .map((set) => ({
      set,
      powers: set._powers.filter(
        (power) => available.has(power) && (!match || power.display_name.toLowerCase().includes(match)),
      ),
    }))
    .filter((group) => group.powers.length > 0);

  return (
    <aside className="bulk-add">
      <h3>
        Bulk add powers
        <button className="bulk-close" title="Close" onClick={onClose}>
          ×
        </button>
      </h3>
      <input
        className="bulk-filter"
        placeholder="Filter..."
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
      />
      {groups.map(({ set, powers }) => (
        <div key={set.name} className="bulk-group">
          <span className="power-group" style={{ background: setColor(set) }}>
            <SetIcon set={set} />
            {set.display_name}
          </span>
          {powers.map((power) => (
            <button
              key={power.name}
              className="bulk-power"
              onClick={() => {
                const pick = hero.firstFreePick(power);
                if (pick >= 0) {
                  setHero({ powers: hero.pickNames(hero.picks.with(pick, power)) });
                }
              }}
            >
              {renderPower({ item: power })}
            </button>
          ))}
        </div>
      ))}
    </aside>
  );
}

export default function Powers({ hero, setHero }: PowersType) {
  // The power whose enhancements are being edited, by name.
  const [editing, setEditing] = useState<string | null>(null);
  const editingPower = hero.powers.find((power) => power.full_name === editing);
  const [sortStat, setSortStat] = useState("");
  const [bulkOpen, setBulkOpen] = useState(false);
  // Nothing more can be added once every pick is filled.
  const canAdd = hero.availablePowers.length > 0;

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

  // While dragging: the pick dragged from, and the pick it's over (null when over nowhere
  // it can go). The list previews the move as it would land.
  const [dragging, setDragging] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const preview = dragging !== null && over !== null ? hero.movedPicks(dragging, over) : null;
  const shown = preview ?? hero.picks;
  const landing = dragging === null ? null : preview ? over : dragging;
  // A small move first, so clicks on slots and the remove button aren't drags.
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));
  const draggedPower = dragging === null ? null : hero.picks[dragging];

  function endDrag(): void {
    setDragging(null);
    setOver(null);
  }

  return (
    <div className="powers-layout">
      <div className="powers" ref={list} style={{ "--name-width": `${nameWidth}px` } as React.CSSProperties}>
        {canAdd && !bulkOpen && (
          <button className="bulk-toggle" onClick={() => setBulkOpen(true)}>
            Bulk add powers...
          </button>
        )}
        <DndContext
          sensors={sensors}
          collisionDetection={pointerWithin}
          onDragStart={(event) => setDragging(Number(event.active.id))}
          onDragOver={(event) => setOver(event.over ? Number(event.over.id) : null)}
          onDragEnd={() => {
            if (preview) {
              setHero({ powers: hero.pickNames(preview) });
            }
            endDrag();
          }}
          onDragCancel={endDrag}
        >
          {shown.map((power, pick) => (
            <PickRow
              key={pick}
              hero={hero}
              setHero={setHero}
              pick={pick}
              power={power}
              landing={pick === landing}
              blocked={dragging !== null && pick !== dragging && !hero.movedPicks(dragging, pick)}
              onEdit={(power) => setEditing(power.full_name)}
            />
          ))}
          {/* The power under the pointer while dragging. */}
          <DragOverlay>
            {draggedPower && dragging !== null && (
              <div className="power-row dragged">
                <PowerBar hero={hero} setHero={setHero} power={draggedPower} pick={dragging} onEdit={() => {}} />
              </div>
            )}
          </DragOverlay>
        </DndContext>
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
      {canAdd && bulkOpen && <BulkAdd hero={hero} setHero={setHero} onClose={() => setBulkOpen(false)} />}
    </div>
  );
}
