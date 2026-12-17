import { Fragment, MouseEvent, useEffect, useRef, useState } from "react";

import type { SetHero } from "../builder.tsx";
import { AvroSlot, Hero, Slot, maxBoost } from "../models";
import {
  addPiece,
  boostPiece,
  powerSlots,
  removePiece,
  replacePieces,
  uniqueElsewhere,
  withPowerSlots,
} from "../models/slotting.ts";
import { EnhancementLevel, Stat, enhancementLevels, powerStats } from "../models/stats.ts";
import { type Totals, globalBuffs } from "../models/totals.ts";

export { globalBuffs };
import { Suggestion, suggestSlotting } from "../models/suggestions.ts";
import { BoostSet, Enhancement, Power, SetBonus, hasFlag } from "../rules";
import { EnhancingGuide, HelpButton } from "./help.tsx";
import { pieceLabel, setName, statLabel } from "./labels.ts";
import { slotProblems } from "./problems.ts";

export const MAX_SLOTS = 6;

interface PickerProps {
  hero: Hero;
  // The build's totals, for what global buffs (set bonuses, Fury, Hasten) add to the power.
  totals: Totals;
  setHero: SetHero;
  power: Power;
  onClose: () => void;
  // The set bonus stat sets are ranked by ("" keeps the default order). It lives with
  // the caller so it survives closing and reopening the picker.
  sortStat: string;
  setSortStat: (stat: string) => void;
  // Opens the comparison of slottings for this power instead.
  onCompare: () => void;
}

export function EnhancementIcon({ enhancement, size = 24 }: { enhancement: Enhancement; size?: number }) {
  return <img src={`/atlas/enhancements/${enhancement.icon}`} width={size} height={size} alt="" />;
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
export function bonusSummary(bonus: SetBonus): string {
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

// The damage procs a damage row averages in, one a line: "Mako's Bite: 42% of 71.75 damage".
export function procNote(stat: Stat): string | undefined {
  return stat.procs
    ?.map(({ name, chance, damage }) => `${name}: ${Math.round(chance * 100)}% of ${damage.toFixed(2)} damage`)
    .join("\n");
}

// A power's numbers: one row per stat, in groups (damage, then timing) under one header.
export function StatTable({ groups }: { groups: Array<Array<Stat>> }) {
  const shown = groups.filter((group) => group.length > 0);
  if (shown.length === 0) {
    return null;
  }
  return (
    <table className="picker-stats">
      <thead>
        <tr>
          <th />
          <th>Base</th>
          <th title="With this power's enhancements">Slotted</th>
          <th title="With global buffs too: set bonuses, Fury, Hasten and the like">Total</th>
        </tr>
      </thead>
      {shown.map((group, i) => (
        <tbody key={i}>
          {group.map((stat) => {
            const note = procNote(stat);
            return (
              <tr key={stat.label} className={stat.divider ? "divider" : ""}>
                <th title={note ? `${stat.label}\n${note}` : stat.label}>{statLabel(stat.label)}</th>
                <td>{stat.base ? stat.format(stat.base) : ""}</td>
                <td className={stat.enhanced !== stat.base ? "changed" : ""} title={note}>
                  {stat.format(stat.enhanced)}
                </td>
                <td className={stat.total !== stat.enhanced ? "total" : ""} title={note}>
                  {stat.format(stat.total)}
                </td>
              </tr>
            );
          })}
        </tbody>
      ))}
    </table>
  );
}

const pct = (value: number) => `${Math.round(value * 100)}%`;

const statusText: Record<EnhancementLevel["status"], string> = {
  room: "room for more",
  good: "near the cap",
  over: "past the cap: most of the extra is lost",
};

// One meter per enhanced aspect, against enhancement diversification: the shaded band is
// where returns diminish, and its right edge is the most worth slotting.
export function DiversificationMeters({ levels }: { levels: Array<EnhancementLevel> }) {
  if (levels.length === 0) {
    return null;
  }
  return (
    <div className="ed-meters">
      {levels.map((level) => {
        const scale = Math.max(level.hardCap * 1.25, level.raw);
        const at = (value: number) => `${(Math.min(value, scale) / scale) * 100}%`;
        const title = [
          `${level.label}: ${pct(level.raw)} slotted, ${pct(level.effective)} after diversification (${statusText[level.status]}).`,
          `Full value up to ${pct(level.softCap)}; past ${pct(level.hardCap)} (${pct(level.target)} effective) only 15% counts.`,
        ].join("\n");
        return (
          <div className={`ed-meter ${level.status}`} key={level.type} title={title}>
            <span className="ed-label">{statLabel(level.label)}</span>
            <span className="ed-bar">
              <span
                className="ed-zone"
                style={{ left: at(level.softCap), width: `calc(${at(level.hardCap)} - ${at(level.softCap)})` }}
              />
              <span className="ed-fill" style={{ width: at(level.raw) }} />
              <span className="ed-cap" style={{ left: at(level.hardCap) }} />
            </span>
            <span className="ed-value">{pct(level.effective)}</span>
          </div>
        );
      })}
    </div>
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
      <div className="bonus-title" title={set.display_name}>
        {setName(set.display_name)} bonuses
      </div>
      {set.bonuses.map((bonus, i) => (
        <div key={i} className={`bonus ${active(bonus) ? "active" : ""}`} title={bonus.text}>
          <span className="bonus-count">{label(bonus)}</span>
          {bonusSummary(bonus)}
        </div>
      ))}
    </div>
  );
}

// A slotting by its pieces, whatever their order: for telling when two are the same.
const slottingKey = (pieces: Array<Enhancement>) =>
  pieces
    .map((piece) => piece.name)
    .sort()
    .join(",");

// What people most often slot in this power (or powers like it) that this build could take.
// Clicking one replaces the power's slotting. One already slotted is greyed out: in the power,
// or in one of the slottings being compared (`slottings`, by name).
export function Suggestions({
  hero,
  power,
  apply,
  slottings,
}: {
  hero: Hero;
  power: Power;
  apply: (pieces: Array<Enhancement>) => void;
  slottings?: Array<{ name: string; pieces: Array<Enhancement> }>;
}) {
  const suggestions = suggestSlotting(hero, power);
  if (suggestions.length === 0) {
    return null;
  }
  // Where a suggestion is slotted already: "now", or the names of the slottings that have it.
  const slottedIn = (suggestion: Suggestion) => {
    if (!slottings) {
      return suggestion.slotted ? "now" : "";
    }
    const key = slottingKey(suggestion.pieces);
    return slottings
      .filter((slotting) => slottingKey(slotting.pieces) === key)
      .map((slotting) => slotting.name)
      .join(", ");
  };
  const describe = (suggestion: Suggestion) => {
    const { pieces, share, fromKind } = suggestion;
    const where = slottedIn(suggestion);
    const counts = new Map<BoostSet, number>();
    for (const piece of pieces) {
      const set = hero.rules.setOf.get(piece.name);
      if (set) {
        counts.set(set, (counts.get(set) ?? 0) + 1);
      }
    }
    const bonuses = [...counts].flatMap(([set, n]) =>
      set.bonuses.filter((bonus) => !bonus.piece && bonus.min_boosts <= n).map((bonus) => `  ${bonus.text}`),
    );
    return [
      ...pieces.map((piece) => piece.display_name),
      ...(bonuses.length ? ["", "Set bonuses:", ...bonuses] : []),
      "",
      `${Math.max(1, Math.round(share * 100))}% of ${fromKind ? "powers like this" : `${power.display_name}s`} in real builds. ${where ? `Slotted ${where === "now" ? "now" : `in ${where}`}.` : "Click to use it instead."}`,
    ].join("\n");
  };
  return (
    <div className="suggestions">
      <span className="suggestions-label">Quickslot:</span>
      {suggestions.map((suggestion, i) => {
        const slotted = !!slottedIn(suggestion);
        return (
          <button
            className={`suggestion ${slotted ? "slotted" : ""}`}
            key={i}
            title={describe(suggestion)}
            onClick={() => !slotted && apply(suggestion.pieces)}
          >
            {suggestion.pieces.map((piece, j) => (
              <EnhancementIcon enhancement={piece} size={20} key={j} />
            ))}
          </button>
        );
      })}
    </div>
  );
}

// The ways the window changes a power's slotting: in the build itself, or in one of the
// slottings being compared (which can copy each change to the others).
export interface SlotOps {
  add: (enhancement: Enhancement) => void;
  // Takes out one, preferring one boosted (or not) when that's given.
  remove: (enhancement: Enhancement, boosted?: boolean) => void;
  boost: (enhancement: Enhancement, boosted: boolean) => void;
  // A whole slotting (a quickslot suggestion) in place of the power's own.
  replace: (pieces: Array<Enhancement>) => void;
}

// Changes made straight to the build.
export function buildSlotOps(hero: Hero, power: Power, setHero: SetHero): SlotOps {
  const all = hero.serialize().slots;
  const mine = powerSlots(all, power);
  const change = (next: Array<AvroSlot>) => {
    if (next !== mine) {
      setHero({ slots: withPowerSlots(all, power, next) });
    }
  };
  return {
    add: (enhancement) => change(addPiece(hero.rules, power, mine, enhancement)),
    remove: (enhancement, boosted) => change(removePiece(mine, enhancement, boosted)),
    boost: (enhancement, boosted) => change(boostPiece(mine, enhancement, boosted)),
    replace: (pieces) => change(replacePieces(hero.rules, power, pieces)),
  };
}

// A modal dialog opened as it mounts. Clicking the backdrop (the dialog element itself,
// outside its content) closes it, and closing calls the dialog's onClose.
export function useModal() {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  const onBackdrop = (event: MouseEvent<HTMLDialogElement>) => {
    if (event.target === dialog.current) {
      dialog.current?.close();
    }
  };
  return { dialog, onBackdrop, close: () => dialog.current?.close() };
}

// A power's six sockets, with its pieces in them. Click a piece to boost it (+5, or +3 for
// specials); right-click takes the boost off, or the piece out if it wasn't boosted. Without
// ops, only shown.
export function SlotSockets({
  hero,
  power,
  ops,
  size = 32,
}: {
  hero: Hero;
  power: Power;
  ops?: SlotOps;
  size?: number;
}) {
  const slots = hero.slotsFor(power);
  const style = { width: size, height: size };
  return (
    <div className="picker-slots">
      {Array.from({ length: MAX_SLOTS }, (_, i) => {
        const slot = slots[i];
        const enhancement = slot?.enhancement;
        if (!enhancement) {
          return <span className="picker-socket" style={style} key={i} />;
        }
        const canBoost = maxBoost(enhancement) > 0;
        const hint = slot.boosted
          ? "right-click to unboost"
          : canBoost
            ? "click to boost, right-click to remove"
            : "right-click to remove";
        const { status, title } = slotProblems(
          hero,
          slot,
          `${enhancement.display_name} (level ${slot.levelLabel})${ops ? ` — ${hint}` : ""}`,
        );
        if (!ops) {
          return (
            <span className={`picker-socket filled shown-only ${status}`} style={style} key={i} title={title}>
              <EnhancementIcon enhancement={enhancement} size={size} />
              <span className="slot-level">{slot.levelLabel}</span>
            </span>
          );
        }
        return (
          <button
            className={`picker-socket filled ${status}`}
            style={style}
            key={i}
            title={title}
            onClick={() => canBoost && !slot.boosted && ops.boost(enhancement, true)}
            onContextMenu={(event) => {
              event.preventDefault();
              if (slot.boosted) {
                ops.boost(enhancement, false);
              } else {
                ops.remove(enhancement, false);
              }
            }}
          >
            <EnhancementIcon enhancement={enhancement} size={size} />
            <span className="slot-level">{slot.levelLabel}</span>
          </button>
        );
      })}
    </div>
  );
}

// Everything that can go in a power, to click into it: its sets (sortable by bonus, with
// the hovered set's bonuses beside them), special enhancements and standard IOs.
export function EnhancementCatalog({
  hero,
  power,
  ops,
  sortStat,
  setSortStat,
}: {
  hero: Hero;
  power: Power;
  ops: SlotOps;
  sortStat: string;
  setSortStat: (stat: string) => void;
}) {
  const [hovered, setHovered] = useState<BoostSet | null>(null);
  const rules = hero.rules;
  const slots = hero.slotsFor(power);
  const full = slots.length >= MAX_SLOTS;
  const slotted = new Set(slots.map((slot) => slot.enhancement?.name));

  // One row per set: for archetype and winter sets, the version this character slots.
  const sets = rules.boostSets.filter(
    (set) => hasFlag(power.allowed_boostset_cats, set.category) && rules.setAt(set, hero.level) === set,
  );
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

  // Without a hovered set, show the first set that has pieces in this power.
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
    onClick: () => ops.add(enh),
    onContextMenu: (event: MouseEvent) => {
      event.preventDefault();
      ops.remove(enh);
    },
  });
  const countOf = (enh: Enhancement) => slots.filter((slot) => slot.enhancement === enh).length;

  return (
    <div className="picker-body catalog">
      <div className="catalog-lists">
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
                    <span className="set-name" title={set.display_name}>
                      {setName(set.display_name)} <small>{levelRange(set)}</small>
                      {total > 0 && <small className="set-score">{formatBonus(activeSort, total)}</small>}
                    </span>
                    {pieces.map((piece) => {
                      const on = slotted.has(piece.name);
                      const taken = on ? null : uniqueElsewhere(hero, power, piece);
                      const inUse =
                        taken &&
                        (taken.piece === piece
                          ? `Unique: already slotted in ${taken.power.display_name}`
                          : `Unique: ${taken.piece.display_name} is already slotted in ${taken.power.display_name}`);
                      return (
                        <button
                          key={piece.name}
                          className={`set-piece ${on ? "on" : ""} ${taken ? "elsewhere" : ""}`}
                          title={inUse ? `${piece.display_name}\n${inUse}` : piece.display_name}
                          aria-pressed={on}
                          disabled={full && !on}
                          onClick={() => (on ? ops.remove(piece) : ops.add(piece))}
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
      {/* Beside the lists, and staying in view as they scroll: the sort and the bonuses. */}
      <div className="catalog-side">
        {sets.length > 0 && (
          <label className="set-sort">
            <span>Sort sets by bonus:</span>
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
    </div>
  );
}

export default function EnhancementPicker({
  hero,
  totals,
  setHero,
  power,
  onClose,
  sortStat,
  setSortStat,
  onCompare,
}: PickerProps) {
  const { dialog, onBackdrop, close } = useModal();
  const rules = hero.rules;
  const slots = hero.slotsFor(power);
  const ops = buildSlotOps(hero, power, setHero);
  const stats = hero.archetype
    ? powerStats(rules, hero.archetype, power, slots, globalBuffs(totals), hero.alphaBoosts)
    : [];

  return (
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
    <dialog className="picker" ref={dialog} onClose={onClose} onClick={onBackdrop}>
      {/* The power and its slots, then side by side its enhancement levels and numbers. */}
      <header className="picker-header">
        <div className="picker-main">
          <div className="picker-title">
            <img src={`/atlas/powers/${power.icon}`} width={32} height={32} alt="" />
            <div>
              <h2>{power.display_name}</h2>
              <div className="picker-help">{power.display_short_help}</div>
            </div>
          </div>
          <div className="picker-slot-row">
            <SlotSockets hero={hero} power={power} ops={ops} />
            <button
              className="picker-compare"
              title="Compare this slotting with others side by side before choosing one"
              onClick={onCompare}
            >
              + Try another slotting
            </button>
          </div>
          <Suggestions hero={hero} power={power} apply={ops.replace} />
        </div>
        <DiversificationMeters levels={enhancementLevels(rules, power, slots)} />
        <StatTable groups={[stats.filter((stat) => stat.kind === "primary")]} />
        <StatTable groups={[stats.filter((stat) => stat.kind === "secondary")]} />
        <HelpButton title="Adding enhancements" className="picker-help-button">
          <EnhancingGuide />
        </HelpButton>
        <button className="picker-close" title="Close" onClick={close}>
          ×
        </button>
      </header>
      <EnhancementCatalog hero={hero} power={power} ops={ops} sortStat={sortStat} setSortStat={setSortStat} />
    </dialog>
  );
}
