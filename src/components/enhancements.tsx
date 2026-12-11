import { Fragment, MouseEvent, useEffect, useRef, useState } from "react";

import { enhancementId } from "../avro/index.ts";
import { Hero, Slot } from "../models";
import { Stat, powerStats } from "../models/stats.ts";
import { BoostSet, Enhancement, Power, SetBonus, hasFlag } from "../rules";
import { pieceLabel } from "./labels.ts";

export const MAX_SLOTS = 6;
const CHARACTER_LEVEL = 50;

interface PickerProps {
  hero: Hero;
  setHero: any;
  power: Power;
  onClose: () => void;
  // The set bonus stat sets are ranked by ("" keeps the default order). It lives with
  // the caller so it survives closing and reopening the picker.
  sortStat: string;
  setSortStat: (stat: string) => void;
}

export function EnhancementIcon({ enhancement, size = 24 }: { enhancement: Enhancement; size?: number }) {
  return <img src={`/atlas/enhancements/${enhancement.icon}`} width={size} height={size} alt="" />;
}

// Crafted pieces sit at the top of their set's range; attuned ones match the character.
function pieceLevel(set: BoostSet | null, enhancement: Enhancement): number {
  if (enhancement.attuned || !set) {
    return CHARACTER_LEVEL;
  }
  return Math.min(set.max_level, CHARACTER_LEVEL);
}

// "(10–25)", "(50)", or nothing for sets that scale to the character.
function levelRange(set: BoostSet): string {
  if (set.scales) {
    return "";
  }
  return set.min_level === set.max_level ? `(${set.max_level})` : `(${set.min_level}–${set.max_level})`;
}

function formatBonus(stat: string, value: number): string {
  if (stat === "Knockback protection") {
    return `${+value.toFixed(2)}`;
  }
  return `+${+(value * 100).toFixed(2)}%`;
}

const kindNames: Record<string, string> = { Defense: "def", Resistance: "res" };

// "+1.5% smashing/lethal res, +2.5% mez resistance": a bonus's stats, grouped where
// several share a value. Bonuses with nothing atlas ranks fall back to the game's text.
function bonusSummary(bonus: SetBonus): string {
  if (bonus.stats.length === 0) {
    return bonus.text;
  }
  const groups = new Map<string, { kind: string; subs: Array<string>; stat: string; value: number }>();
  for (const [stat, value] of bonus.stats) {
    const [, kind, sub] = stat.match(/^(\w+) \((.+)\)$/) ?? [];
    const key = `${kind ?? stat}|${value}`;
    const group = groups.get(key) ?? { kind: kind ?? stat, subs: [], stat, value };
    if (sub) {
      group.subs.push(sub.toLowerCase());
    }
    groups.set(key, group);
  }
  return [...groups.values()]
    .map(({ kind, subs, stat, value }) => {
      const name = subs.length ? `${subs.join("/")} ${kindNames[kind] ?? kind.toLowerCase()}` : stat.toLowerCase();
      return `${formatBonus(stat, value)} ${name}`;
    })
    .join(", ");
}

// Special enhancements, by name prefix, in the order they're listed.
const specialFamilies: Array<[string, string]> = [
  ["hamidon_", "Hamidon"],
  ["synthetic_hamidon_", "Synthetic Hamidon"],
  ["titan_", "Titan"],
  ["hydra_", "Hydra"],
  ["dsync_", "D-Sync"],
  ["yins_", "Yin's Talismans"],
];

// "Nucleolus Exposure (Acc/Dam)" -> "acc/dam"
function specialLabel(enhancement: Enhancement): string {
  const aspects = enhancement.display_name.match(/\(([^)]*)\)$/)?.[1];
  return aspects ? pieceLabel(aspects) : enhancement.display_name;
}

// Stats people most often slot sets for come first in the sort menu.
const statOrder = [
  "Recharge",
  "Defense (Melee)",
  "Defense (Ranged)",
  "Defense (AoE)",
  "Defense (Smashing)",
  "Defense (Lethal)",
  "Defense (Fire)",
  "Defense (Cold)",
  "Defense (Energy)",
  "Defense (Negative)",
  "Defense (Psionic)",
  "Max HP",
  "Regeneration",
  "Recovery",
  "Max endurance",
  "Accuracy",
  "Damage",
];

function statRank(stat: string): number {
  const index = statOrder.indexOf(stat);
  return index < 0 ? statOrder.length : index;
}

function StatTable({ stats }: { stats: Array<Stat> }) {
  if (stats.length === 0) {
    return null;
  }
  return (
    <table className="picker-stats">
      <thead>
        <tr>
          <th />
          <th>Base</th>
          <th>Enhanced</th>
        </tr>
      </thead>
      <tbody>
        {stats.map((stat) => (
          <tr key={stat.label} className={stat.divider ? "divider" : ""}>
            <th>{stat.label}</th>
            <td>{stat.base ? stat.format(stat.base) : ""}</td>
            <td className={stat.enhanced !== stat.base ? "changed" : ""}>{stat.format(stat.enhanced)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function BonusPanel({ hero, set, slots }: { hero: Hero; set: BoostSet | null; slots: Array<Slot> }) {
  if (!set) {
    return <div className="bonus-panel hint">Hover over a set to see its bonuses.</div>;
  }
  const slotted = slots.filter((slot) => slot.enhancement && set.pieceNames.includes(slot.enhancement.name));
  const active = (bonus: SetBonus) =>
    bonus.piece ? slotted.some((slot) => slot.enhancement?.name === bonus.piece) : slotted.length >= bonus.min_boosts;
  const label = (bonus: SetBonus) => {
    if (!bonus.piece) {
      return `${bonus.min_boosts}`;
    }
    const piece = hero.rules.boosts.get(bonus.piece);
    return piece ? pieceLabel(piece.pieceName) : "unique";
  };
  return (
    <div className="bonus-panel">
      <div className="bonus-title">{set.display_name} bonuses</div>
      {set.bonuses.map((bonus, i) => (
        <div key={i} className={`bonus ${active(bonus) ? "active" : ""}`} title={bonus.text}>
          <span className="bonus-count">{label(bonus)}</span>
          {bonusSummary(bonus)}
        </div>
      ))}
    </div>
  );
}

export default function EnhancementPicker({ hero, setHero, power, onClose, sortStat, setSortStat }: PickerProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  const [hovered, setHovered] = useState<BoostSet | null>(null);

  const rules = hero.rules;
  const slots = hero.slotsFor(power);
  const full = slots.length >= MAX_SLOTS;
  const slotted = new Set(slots.map((slot) => slot.enhancement?.name));

  const add = (enhancement: Enhancement, level: number) => {
    if (full) {
      return;
    }
    setHero({
      slots: [
        ...hero.slots.map((slot) => slot.serialize()),
        { power: power.name, enhancement: enhancementId(enhancement.name), level, relativeLevel: 0 },
      ],
    });
  };
  const remove = (removed: Slot) => {
    setHero({ slots: hero.slots.filter((slot) => slot !== removed).map((slot) => slot.serialize()) });
  };
  const togglePiece = (set: BoostSet, piece: Enhancement) => {
    const existing = slots.find((slot) => slot.enhancement === piece);
    if (existing) {
      remove(existing);
    } else {
      add(piece, pieceLevel(set, piece));
    }
  };

  // Clicking the backdrop (the dialog element itself, outside its content) closes it.
  const onBackdrop = (event: MouseEvent<HTMLDialogElement>) => {
    if (event.target === dialog.current) {
      dialog.current?.close();
    }
  };

  const sets = rules.boostSets.filter((set) => hasFlag(power.allowed_boostset_cats, set.category));
  const sortStats = [...new Set(sets.flatMap((set) => set.bonuses.flatMap((b) => b.stats.map(([stat]) => stat))))].sort(
    (a, b) => statRank(a) - statRank(b) || a.localeCompare(b),
  );
  const activeSort = sortStats.includes(sortStat) ? sortStat : "";
  // Sorting ranks sets within each category, so the category headings stay. Sets without
  // the chosen bonus move to a group of their own at the end.
  const byName = (a: BoostSet, b: BoostSet) => a.display_name.localeCompare(b.display_name);
  const relevant = activeSort ? sets.filter((set) => set.bonusTotal(activeSort) > 0) : sets;
  const groups = [...new Set(relevant.map((set) => set.categoryName))].sort().map((category) => ({
    heading: category,
    sets: relevant
      .filter((set) => set.categoryName === category)
      .sort((a, b) => (activeSort ? b.bonusTotal(activeSort) - a.bonusTotal(activeSort) : 0) || byName(a, b)),
  }));
  const irrelevant = sets.filter((set) => !relevant.includes(set)).sort(byName);
  if (irrelevant.length > 0) {
    groups.push({ heading: "No relevant set bonus", sets: irrelevant });
  }

  // Without a hovered set, show the first set that has pieces in this power.
  // Piece columns fit their longest label and share spare width in proportion to it, so
  // the list fills the row without padding "acc/dam" as much as "acc/dam/end/rech".
  const columnWeights = Array.from({ length: 6 }, (_, i) =>
    Math.max(
      1,
      ...sets.map((set) => {
        const piece = rules.boosts.get(set.pieceNames[i] ?? "");
        return piece ? pieceLabel(piece.pieceName).length : 0;
      }),
    ),
  );
  const setColumns = `24px max-content ${columnWeights.map((w) => `minmax(max-content, ${w}fr)`).join(" ")}`;

  const shownSet = hovered ?? sets.find((set) => set.pieceNames.some((name) => slotted.has(name))) ?? null;

  const basics = [...rules.boosts.values()]
    .filter((enh) => enh.isBasicIO && hasFlag(power.boosts_allowed, enh.boosts_allowed))
    .sort((a, b) => a.shortName.localeCompare(b.shortName));

  // Specials go in any power that takes at least one of their types (flags are < 2^31).
  const specials = specialFamilies
    .map(([prefix, heading]) => ({
      heading,
      items: [...rules.boosts.values()]
        .filter((enh) => enh.name.startsWith(prefix) && (enh.boosts_allowed & power.boosts_allowed) !== 0)
        .sort((a, b) => specialLabel(a).localeCompare(specialLabel(b))),
    }))
    .filter((family) => family.items.length > 0);

  // Basic IOs and specials aren't set pieces: click adds one, right-click removes one.
  const addRemove = (enh: Enhancement) => ({
    onClick: () => add(enh, CHARACTER_LEVEL),
    onContextMenu: (event: MouseEvent) => {
      event.preventDefault();
      const last = slots.filter((slot) => slot.enhancement === enh).at(-1);
      if (last) {
        remove(last);
      }
    },
  });
  const countOf = (enh: Enhancement) => slots.filter((slot) => slot.enhancement === enh).length;

  const stats = hero.archetype ? powerStats(rules, hero.archetype, power, slots) : [];

  return (
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
    <dialog className="picker" ref={dialog} onClose={onClose} onClick={onBackdrop}>
      <header className="picker-header">
        {/* Left: the power, its slots, its numbers. Right: set bonuses and the sort. */}
        <div className="picker-main">
          <div className="picker-title">
            <img src={`/atlas/powers/${power.icon}`} width={32} height={32} alt="" />
            <div>
              <h2>{power.display_name}</h2>
              <div className="picker-help">{power.display_short_help}</div>
            </div>
          </div>
          <div className="picker-slots">
            {Array.from({ length: MAX_SLOTS }, (_, i) => {
              const slot = slots[i];
              if (!slot?.enhancement) {
                return <span className="picker-socket" key={i} />;
              }
              return (
                <button
                  className="picker-socket filled"
                  key={i}
                  title={`${slot.enhancement.display_name} (level ${slot.level}) — click to remove`}
                  onClick={() => remove(slot)}
                >
                  <EnhancementIcon enhancement={slot.enhancement} size={32} />
                  <span className="slot-level">{slot.level}</span>
                </button>
              );
            })}
          </div>
          <div className="picker-summary">
            <StatTable stats={stats.filter((stat) => stat.kind === "primary")} />
            <StatTable stats={stats.filter((stat) => stat.kind === "secondary")} />
          </div>
        </div>
        <div className="picker-side">
          {sets.length > 0 && (
            <label className="set-sort">
              <span>Sort by bonus:</span>
              <select value={activeSort} onChange={(e) => setSortStat(e.target.value)}>
                <option value="">Name</option>
                {sortStats.map((stat) => (
                  <option key={stat} value={stat}>
                    {stat}
                  </option>
                ))}
              </select>
            </label>
          )}
          <BonusPanel hero={hero} set={shownSet} slots={slots} />
        </div>
        <button className="picker-close" title="Close" onClick={() => dialog.current?.close()}>
          ×
        </button>
      </header>

      <div className="picker-body">
        <div className="set-list" style={{ gridTemplateColumns: setColumns }}>
          {groups.map(({ heading, sets: groupSets }) => (
            <Fragment key={heading}>
              <h3>{heading}</h3>
              {groupSets.map((set) => {
                const pieces = set.pieceNames.map((name) => rules.boosts.get(name)).filter((p) => !!p);
                const total = activeSort ? set.bonusTotal(activeSort) : 0;
                return (
                  <div
                    className={`set-row ${shownSet === set ? "shown" : ""}`}
                    key={set.name}
                    onMouseOver={() => setHovered(set)}
                    onFocus={() => setHovered(set)}
                  >
                    {pieces[0] ? <EnhancementIcon enhancement={pieces[0]} /> : <span />}
                    <span className="set-name">
                      {set.display_name} <small>{levelRange(set)}</small>
                      {total > 0 && <small className="set-score">{formatBonus(activeSort, total)}</small>}
                    </span>
                    {pieces.map((piece) => {
                      const on = slotted.has(piece.name);
                      return (
                        <button
                          key={piece.name}
                          className={`set-piece ${on ? "on" : ""}`}
                          title={piece.display_name}
                          aria-pressed={on}
                          disabled={full && !on}
                          onClick={() => togglePiece(set, piece)}
                        >
                          {pieceLabel(piece.pieceName)}
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </Fragment>
          ))}
        </div>

        {specials.length > 0 && (
          <section>
            <h3>Special enhancements</h3>
            <div className="special-list">
              {specials.map(({ heading, items }) => (
                <div className="special-row" key={heading}>
                  <EnhancementIcon enhancement={items[0]} />
                  <span className="special-name">{heading}</span>
                  <span className="special-items">
                    {items.map((enh) => {
                      const count = countOf(enh);
                      return (
                        <button
                          key={enh.name}
                          className={`set-piece ${count ? "on" : ""} ${full && !count ? "unavailable" : ""}`}
                          title={`${enh.display_name}: click to add, right-click to remove one`}
                          {...addRemove(enh)}
                        >
                          {specialLabel(enh)}
                          {count > 1 && ` ×${count}`}
                        </button>
                      );
                    })}
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}

        <section>
          <h3>Standard IOs</h3>
          <div className="io-grid">
            {basics.map((enh) => {
              const count = countOf(enh);
              return (
                <button
                  key={enh.name}
                  className={`io ${full && count === 0 ? "unavailable" : ""}`}
                  title={`${enh.display_name}: click to add, right-click to remove one`}
                  {...addRemove(enh)}
                >
                  <EnhancementIcon enhancement={enh} />
                  {enh.shortName}
                  {count > 0 && <span className="io-count">×{count}</span>}
                </button>
              );
            })}
          </div>
        </section>
      </div>
    </dialog>
  );
}
