import { useLayoutEffect, useRef, useState } from "react";
import { Combobox } from "@base-ui/react/combobox";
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

import type { SetHero } from "../builder.tsx";
import { Hero, Slot, switchable } from "../models";
import type { Totals } from "../models/totals.ts";
import { powerHitChance, targetLabel } from "../models/stats.ts";
import { Power, PowerSet, PowerType } from "../rules";
import EnhancementPicker, { EnhancementIcon, globalBuffs } from "./enhancements.tsx";
import { ComboPopup } from "./combo.tsx";
import { slotProblems, withProblems } from "./problems.ts";
import { setColor } from "./powersets.tsx";

// A power in a menu or the bulk add list: its icon, name and level.
function PowerOption({ power }: { power: Power }) {
  return (
    <span className="power-option">
      <img src={`/atlas/powers/${power.icon}`} width={22} height={22} alt="" />
      {power.display_name} <span className="power-level">({power.available_level + 1})</span>
    </span>
  );
}

// Where a bar without a remove button keeps the button's room, so every bar is one length.
function RemovePlaceholder() {
  return (
    <span className="remove-power-btn" style={{ visibility: "hidden" }}>
      ×
    </span>
  );
}

// Power menus group their options by powerset, each under a header in the set's style.
interface PowerGroup {
  set: PowerSet;
  items: Array<Power>;
}

function powerGroups(hero: Hero, powers: Array<Power>): Array<PowerGroup> {
  return hero.powersets
    .map((set) => ({ set, items: set._powers.filter((power) => powers.includes(power)) }))
    .filter((group) => group.items.length > 0);
}

// No set icon here: next to the power icons it reads as another power to pick.
function PowerGroupLabel({ set }: { set: PowerSet }) {
  return (
    <span className="power-group" style={{ background: setColor(set) }}>
      {set.display_name}
    </span>
  );
}

interface PowersType {
  hero: Hero;
  setHero: SetHero;
  // The build's totals, for hit chances; left out where a bar is only a preview (dragging).
  totals?: Totals;
}

// "[82%]" after a power's name when it rolls to hit and could miss the target foes.
function HitFlag({ hero, power, totals }: { hero: Hero; power: Power; totals?: Totals }) {
  if (!totals) {
    return null;
  }
  const chance = powerHitChance(hero.rules, power, hero.slotsFor(power), globalBuffs(totals), hero.alphaBoosts);
  if (chance === null || chance >= 0.95 - 1e-9) {
    return null;
  }
  return (
    <span
      className="hit-flag"
      title={`${Math.round(chance * 100)}% chance to hit ${targetLabel(totals.target.level, totals.levelShift).replace(/^vs /, "")} foes`}
    >
      [{Math.round(chance * 100)}%]
    </span>
  );
}

// Hovering a power (or focusing it) shows its details beside the list, where there's room;
// they stay up when the pointer leaves the list, until another power is hovered.
interface HoverType {
  hovered: Power | null;
  onHover: (power: Power | null) => void;
}

// A slotted enhancement: click to edit the power's slotting, right-click to take it out.
function Enhancement({
  hero,
  slot,
  onClick,
  onRemove,
}: {
  hero: Hero;
  slot: Slot;
  onClick: () => void;
  onRemove: () => void;
}) {
  const { status, title } = slotProblems(hero, slot, `${slot.enhancement?.display_name} (${slot.levelLabel})`);
  return (
    <button
      className={`enhancement-slot ${status}`}
      title={`${title}\nRight-click to remove`}
      onClick={onClick}
      onContextMenu={(event) => {
        event.preventDefault();
        onRemove();
      }}
    >
      {slot.enhancement && <EnhancementIcon enhancement={slot.enhancement} size={24} />}
    </button>
  );
}

function switchTitle(hero: Hero, power: Power): string {
  if (power.type === PowerType.Toggle) {
    return hero.isOn(power) ? "On: counted in the totals. Click to turn off" : "Off. Click to turn on";
  }
  return hero.isOn(power)
    ? "Used: its buff is counted in the totals. Click to leave it out"
    : "Not used: left out of the totals. Click to count it";
}

function PowerBar({
  hero,
  setHero,
  power,
  pick,
  onEdit,
  totals,
}: PowersType & { power: Power; pick: number | null; onEdit: () => void }) {
  const slots = hero.slotsFor(power);
  // What's wrong with the power where it's taken. While dragging, picks preview powers in
  // other places, which the build's validation doesn't cover.
  const problems = pick !== null && hero.picks[pick] === power ? hero.validation.picks.get(pick) : undefined;
  return (
    <div
      className={`power-bar ${problems ? "invalid" : ""}`}
      title={problems ? withProblems(power.display_name, problems) : undefined}
    >
      {/* A toggle's icon turns it on and off (travel powers start off), a timed buff click's
          marks it used or not; the name opens the power's details. */}
      {switchable(power) ? (
        <button
          className={`power-icon power-switch ${power.type === PowerType.Toggle ? "toggle" : "click"} ${hero.isOn(power) ? "on" : "off"}`}
          title={switchTitle(hero, power)}
          aria-pressed={hero.isOn(power)}
          onClick={() => setHero({ toggled: hero.withToggled(power) })}
        >
          <img src={`/atlas/powers/${power.icon}`} width={30} height={30} alt="" />
        </button>
      ) : (
        <img className="power-icon" src={`/atlas/powers/${power.icon}`} width={30} height={30} alt="" />
      )}
      <button className="power-name" title="Details and enhancements" onClick={onEdit}>
        {power.display_name}
        <HitFlag hero={hero} power={power} totals={totals} />
      </button>
      <span className="enhancement-container">
        {slots.map((slot, i) => (
          <Enhancement
            hero={hero}
            slot={slot}
            key={i}
            onClick={onEdit}
            onRemove={() =>
              setHero({ slots: hero.slots.filter((other) => other !== slot).map((other) => other.serialize()) })
            }
          />
        ))}
        {/* Empty sockets: the power's share of the slots not placed yet (see openSockets). */}
        {Array.from({ length: hero.openSockets.get(power) ?? 0 }, (_, i) => (
          <button key={`open${i}`} className="enhancement-slot empty" title="Add enhancements" onClick={onEdit}>
            {i === 0 ? "+" : ""}
          </button>
        ))}
      </span>
      {pick === null ? (
        <RemovePlaceholder />
      ) : (
        <button
          className="remove-power-btn"
          title="Remove power"
          onClick={() => setHero({ powers: hero.pickNames(hero.picks.with(pick, null)) })}
        >
          ×
        </button>
      )}
    </div>
  );
}

// An empty pick, the same size as a power bar. Clicking it opens a menu of the powers
// that can go there, with a filter box at its top.
function EmptyPick({ hero, setHero, pick }: PowersType & { pick: number }) {
  const choices = hero.choicesFor(pick);
  return (
    <Combobox.Root
      items={powerGroups(hero, choices)}
      value={null}
      onValueChange={(power: Power | null) =>
        power && setHero({ powers: hero.pickNames(hero.picks.with(pick, power)) })
      }
      itemToStringLabel={(power: Power) => power.display_name}
    >
      <Combobox.Trigger className="power-bar empty-pick" disabled={choices.length === 0}>
        <span className="power-icon" />
        <span className="power-name">{choices.length ? "Choose a power" : ""}</span>
        <span className="enhancement-container" />
        <RemovePlaceholder />
      </Combobox.Trigger>
      <ComboPopup empty="No powers match" className="pick-chooser">
        <Combobox.Input
          className="combo-input combo-filter"
          placeholder={`Level ${hero.rules.power_levels[pick]} power...`}
          aria-label={`Level ${hero.rules.power_levels[pick]} power`}
        />
        <Combobox.List className="combo-list">
          {(group: PowerGroup) => (
            <Combobox.Group key={group.set.name} items={group.items}>
              <Combobox.GroupLabel className="combo-group-label">
                <PowerGroupLabel set={group.set} />
              </Combobox.GroupLabel>
              <Combobox.Collection>
                {(power: Power) => (
                  <Combobox.Item key={power.full_name} value={power} className="combo-item">
                    <PowerOption power={power} />
                  </Combobox.Item>
                )}
              </Combobox.Collection>
            </Combobox.Group>
          )}
        </Combobox.List>
      </ComboPopup>
    </Combobox.Root>
  );
}

// One power pick: its level and the power shown there (or an empty bar). Every pick is a
// drop target, disabled while dragging a power that can't go there, and a filled pick
// can be dragged. While dragging, picks show where powers would end up; `landing` marks
// the pick the dragged power would land in.
function PickRow({
  hero,
  setHero,
  totals,
  pick,
  power,
  landing,
  blocked,
  onEdit,
  hovered,
  onHover,
}: PowersType &
  HoverType & {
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
        <div
          className={`power-row ${landing ? "landing" : ""} ${hovered === power ? "hovered" : ""}`}
          ref={dragRef}
          data-power={power.full_name}
          onMouseEnter={() => onHover(power)}
          onFocus={() => onHover(power)}
          {...listeners}
          {...attributes}
        >
          <PowerBar
            hero={hero}
            setHero={setHero}
            totals={totals}
            power={power}
            pick={pick}
            onEdit={() => onEdit(power)}
          />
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
  const match = filter.trim().toLowerCase();
  const groups = powerGroups(
    hero,
    hero.availablePowers.filter((power) => !match || power.display_name.toLowerCase().includes(match)),
  );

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
      {groups.map(({ set, items }) => (
        <div key={set.name} className="bulk-group">
          <PowerGroupLabel set={set} />
          {items.map((power) => (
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
              <PowerOption power={power} />
            </button>
          ))}
        </div>
      ))}
    </aside>
  );
}

export default function Powers({
  hero,
  setHero,
  totals,
  hovered,
  onHover,
}: PowersType & HoverType & { totals: Totals }) {
  // The power whose enhancements are being edited, by name.
  const [editing, setEditing] = useState<string | null>(null);
  const editingPower = [...hero.powers, ...hero.inherents].find((power) => power.full_name === editing);
  const edit = (power: Power) => {
    onHover(null);
    setEditing(power.full_name);
  };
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
        {hero.archetype && canAdd && !bulkOpen && (
          <div className="powers-toolbar">
            <button className="bulk-toggle" onClick={() => setBulkOpen(true)}>
              Bulk add powers...
            </button>
          </div>
        )}
        <DndContext
          sensors={sensors}
          collisionDetection={pointerWithin}
          onDragStart={(event) => {
            onHover(null);
            setDragging(Number(event.active.id));
          }}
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
              totals={totals}
              pick={pick}
              power={power}
              landing={pick === landing}
              blocked={dragging !== null && pick !== dragging && !hero.movedPicks(dragging, pick)}
              onEdit={edit}
              hovered={dragging === null ? hovered : null}
              onHover={(power) => dragging === null && onHover(power)}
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
        {/* Powers every character has, which can be slotted but not picked or moved. */}
        {hero.inherents.length > 0 && <h3 className="inherent-heading">Inherent</h3>}
        {hero.inherents.map((power) => (
          <div className="pick" key={power.full_name}>
            <span className="pick-level" />
            <div
              className={`power-row ${hovered === power ? "hovered" : ""}`}
              data-power={power.full_name}
              onMouseEnter={() => onHover(power)}
              onFocus={() => onHover(power)}
            >
              <PowerBar
                hero={hero}
                setHero={setHero}
                totals={totals}
                power={power}
                pick={null}
                onEdit={() => edit(power)}
              />
            </div>
          </div>
        ))}
        {editingPower && (
          <EnhancementPicker
            key={editingPower.name}
            hero={hero}
            totals={totals}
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
