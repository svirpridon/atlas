import { useEffect, useMemo, useState } from "react";

import type { SetHero } from "../builder.tsx";
import { AvroSlot, Hero } from "../models";
import {
  addPiece,
  boostPiece,
  pasteSlots,
  powerSlots,
  removePiece,
  replacePieces,
  withPowerSlots,
} from "../models/slotting.ts";
import { Stat, describeKinds, enhancementLevels, powerStats } from "../models/stats.ts";
import { Totals, typedChanges } from "../models/totals.ts";
import { Power } from "../rules";
import {
  DiversificationMeters,
  EnhancementCatalog,
  SlotOps,
  SlotSockets,
  Suggestions,
  procNote,
  globalBuffs,
  useModal,
} from "./enhancements.tsx";
import { CompareGuide, HelpButton } from "./help.tsx";
import { statLabel } from "./labels.ts";

// Comparing slottings before choosing one: two slottings of one power ("what to slot"), or
// one slotting tried in several powers ("where to slot"). Each column is the build as it would
// be with that slotting; the catalog below edits the column being edited, and can copy each
// change to the other columns where it fits. Nothing changes in the build until a column is
// used.

// Four columns fit the dialog; five where the window is wide enough for them at their
// narrowest (19rem each, 8px apart, 12px either side).
const MAX_LANES = 4;
function columnsThatFit(): number {
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  return window.innerWidth * 0.96 >= 5 * 19 * rem + 4 * 8 + 24 ? 5 : MAX_LANES;
}

interface Lane {
  power: Power;
  slots: Array<AvroSlot>;
}

// One column's build: the hero with the column's slotting in its power, and its totals.
interface LaneView {
  hero: Hero;
  totals: Totals;
}

interface CompareProps {
  hero: Hero;
  setHero: SetHero;
  totals: Totals;
  // The totals for another version of the build, seen the same way as the build's own.
  totalsFor: (hero: Hero) => Totals;
  powers: Array<Power>;
  onClose: () => void;
  sortStat: string;
  setSortStat: (stat: string) => void;
}

// A change, signed, with enough decimals for two significant digits but no more than `most`;
// "" when it rounds to nothing there, so changes too small to matter aren't listed.
function signed(value: number, most: number, unit = ""): string {
  const decimals = Math.max(0, Math.min(most, 1 - Math.floor(Math.log10(Math.abs(value)))));
  const shown = +value.toFixed(decimals);
  return shown === 0 ? "" : `${shown > 0 ? "+" : ""}${shown}${unit}`;
}
const signedPercent = (value: number) => signed(value * 100, 2, "%");
const signedNumber = (value: number) => signed(value, 1);

// A build number that slotting can change: how to read it, and whether more is better.
interface Measure {
  label: string;
  get: (totals: Totals) => number;
  format: (delta: number) => string;
  lowerIsBetter?: boolean;
}

// Defense and resistance come first, folded by typedChanges.
const MEASURES: Array<Measure> = [
  { label: "Recharge", get: (totals) => totals.recharge, format: signedPercent },
  { label: "Damage", get: (totals) => totals.damage, format: signedPercent },
  { label: "Accuracy", get: (totals) => totals.accuracy, format: signedPercent },
  { label: "To hit", get: (totals) => totals.toHit, format: signedPercent },
  { label: "Max HP", get: (totals) => totals.maxHP, format: signedNumber },
  { label: "Regeneration", get: (totals) => totals.regeneration, format: signedPercent },
  { label: "Absorb", get: (totals) => totals.absorb, format: signedNumber },
  { label: "Max endurance", get: (totals) => totals.maxEndurance, format: signedNumber },
  { label: "Recovery", get: (totals) => totals.recovery, format: signedPercent },
  { label: "Endurance discount", get: (totals) => totals.enduranceDiscount, format: signedPercent },
  {
    label: "Endurance use",
    get: (totals) => totals.enduranceUse,
    format: (delta) => signed(delta, 2, "/s"),
    lowerIsBetter: true,
  },
];

// What a column's slotting does to the whole build (set bonuses, mostly), against the build now.
function BuildChanges({ before, after }: { before: Totals; after: Totals }) {
  const typed = typedChanges(before, after).map(({ stat, kinds, delta }) => ({
    measure: { label: `${statLabel(stat)} (${describeKinds(kinds)})`, format: signedPercent, lowerIsBetter: false },
    delta,
  }));
  const changes = [
    ...typed,
    ...MEASURES.map((measure) => ({ measure, delta: measure.get(after) - measure.get(before) })),
  ].filter(({ measure, delta }) => measure.format(delta) !== "");
  return (
    <div className="lane-changes">
      <div className="lane-subhead">Build vs now</div>
      {changes.length === 0 && <div className="lane-none">No change</div>}
      {changes.map(({ measure, delta }) => (
        <div
          key={measure.label}
          className={`lane-change ${delta > 0 !== !!measure.lowerIsBetter ? "better" : "worse"}`}
        >
          <span>{measure.format(delta)}</span> {statLabel(measure.label)}
        </div>
      ))}
    </div>
  );
}

// Power numbers where less is better: what it costs and how long it takes.
const LESS_IS_BETTER = new Set(["Recharge", "Endurance", "Activation"]);

// The power's numbers in a column, beside the build's now: green where this column's are
// better, red where they're worse.
function StatCompare({ now, here }: { now: Array<Stat>; here: Array<Stat> }) {
  const rows = here.filter((stat) => stat.kind === "primary" || stat.kind === "secondary");
  if (rows.length === 0) {
    return null;
  }
  return (
    <table className="picker-stats lane-stats">
      <thead>
        <tr>
          <th />
          <th title="The power's numbers in the build now">Now</th>
          <th title="With this column's slotting">Here</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((stat) => {
          const before = now.find((other) => other.label === stat.label);
          const shownBefore = before ? before.format(before.total) : "";
          const shownHere = stat.format(stat.total);
          const more = stat.total > (before?.total ?? 0);
          const better = more !== LESS_IS_BETTER.has(stat.label);
          const note = noteOf(stat);
          return (
            <tr key={stat.label}>
              <th title={note ? `${stat.label}\n${note}` : stat.label}>{statLabel(stat.label)}</th>
              <td title={before && noteOf(before)}>{shownBefore}</td>
              <td className={shownHere === shownBefore ? "" : better ? "better" : "worse"} title={note}>
                {shownHere}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

// Every row any of the panels has, in order: what it does, then what it costs, so the
// panels' rows line up.
function statRows(all: Array<Array<Stat>>): Array<string> {
  const labels = (kind: Stat["kind"]) => [
    ...new Set(all.flatMap((stats) => stats.filter((stat) => stat.kind === kind).map((stat) => stat.label))),
  ];
  return [...labels("primary"), ...labels("secondary")];
}

// One panel's power numbers in a column: the rows every panel has, blank where this one has
// none. Against the current slotting, green where this one's are better, red where worse.
function StatColumn({
  rows,
  stats,
  against,
  heading,
}: {
  rows: Array<string>;
  stats: Array<Stat>;
  against?: Array<Stat>;
  heading: string;
}) {
  if (rows.length === 0) {
    return null;
  }
  return (
    <table className="picker-stats lane-stats">
      <thead>
        <tr>
          <th />
          <th>{heading}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((label) => {
          const stat = stats.find((each) => each.label === label);
          const before = against?.find((each) => each.label === label);
          const shown = stat ? stat.format(stat.total) : "";
          const shownBefore = before ? before.format(before.total) : "";
          const more = (stat?.total ?? 0) > (before?.total ?? 0);
          const better = more !== LESS_IS_BETTER.has(label);
          const note = stat && noteOf(stat);
          return (
            <tr key={label} className={stat?.divider ? "divider" : ""}>
              <th title={note ? `${label}\n${note}` : label}>{statLabel(label)}</th>
              <td className={!against || shown === shownBefore ? "" : better ? "better" : "worse"} title={note}>
                {shown}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

// Comparing, a power's damage is one row, its total; hovering shows each type's and each
// proc's part.
function foldDamage(stats: Array<Stat>): Array<Stat> {
  const types = stats.filter((stat) => stat.damage === "type");
  if (types.length === 0) {
    return stats;
  }
  const sum = (get: (stat: Stat) => number) => types.reduce((acc, stat) => acc + get(stat), 0);
  const procs = types.flatMap((stat) => stat.procs ?? []);
  const note = [
    ...types.map((stat) => `${stat.label}: ${stat.format(stat.total)}`),
    ...(procs.length ? ["", "With procs, on average:", procNote({ ...types[0], procs })!] : []),
  ].join("\n");
  const damage: Stat = {
    ...types[0],
    label: "Damage",
    base: sum((stat) => stat.base),
    enhanced: sum((stat) => stat.enhanced),
    total: sum((stat) => stat.total),
    damage: "total",
    procs: undefined,
    divider: false,
    note,
  };
  const at = stats.indexOf(types[0]);
  const rest = stats.filter((stat) => !stat.damage);
  return rest.toSpliced(at, 0, damage);
}

const noteOf = (stat: Stat) => stat.note ?? procNote(stat);

function powerNumbers(view: LaneView, power: Power): Array<Stat> {
  const { hero, totals } = view;
  return hero.archetype
    ? foldDamage(
        powerStats(hero.rules, hero.archetype, power, hero.slotsFor(power), globalBuffs(totals), hero.alphaBoosts),
      )
    : [];
}

export default function SlottingCompare({
  hero,
  setHero,
  totals,
  totalsFor,
  powers,
  onClose,
  sortStat,
  setSortStat,
}: CompareProps) {
  const { dialog, onBackdrop, close } = useModal();
  // How many columns fit, kept up to date as the window is resized.
  const [columns, setColumns] = useState(columnsThatFit);
  useEffect(() => {
    const resize = () => setColumns(columnsThatFit());
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);
  const rules = hero.rules;
  const single = powers.length === 1;
  const all = useMemo(() => hero.serialize().slots, [hero]);
  // Every column starts as the power's slotting now: for one power, two copies to change.
  const start = (power: Power): Lane => ({ power, slots: powerSlots(all, power) });
  const [lanes, setLanes] = useState<Array<Lane>>(() => powers.map(start));
  const [active, setActive] = useState(0);
  // Copying each change to the other columns: the point of trying one slotting in several
  // powers, and not of comparing two slottings of one.
  const [mirror, setMirror] = useState(!single);

  const views: Array<LaneView> = useMemo(
    () =>
      lanes.map((lane) => {
        const laneHero = new Hero(rules, { ...hero.serialize(), slots: withPowerSlots(all, lane.power, lane.slots) });
        return { hero: laneHero, totals: totalsFor(laneHero) };
      }),
    [lanes, hero, all, rules, totalsFor],
  );
  const now: LaneView = { hero, totals };
  // One power: its slotting now, shown on the left beside the slottings tried, row for row.
  const current = single ? powerNumbers(now, powers[0]) : [];
  const numbers = views.map((view, index) => powerNumbers(view, lanes[index].power));
  const rows = statRows([current, ...numbers]);

  // Resetting or clearing a column makes it the one being edited, to fill it again.
  const setLane = (index: number, slots: Array<AvroSlot>) => {
    setActive(index);
    setLanes((current) => current.with(index, { ...current[index], slots }));
  };

  // Changes to one column, copied to the others (where the power takes the piece and has
  // room) while copying is on.
  const opsFor = (index: number): SlotOps => {
    const apply = (own: (lane: Lane) => Array<AvroSlot>, others: (lane: Lane) => Array<AvroSlot>) => {
      setActive(index);
      setLanes((current) =>
        current.map((lane, i) =>
          i === index ? { ...lane, slots: own(lane) } : mirror ? { ...lane, slots: others(lane) } : lane,
        ),
      );
    };
    return {
      add: (enhancement) =>
        apply(
          (lane) => addPiece(rules, lane.power, lane.slots, enhancement),
          (lane) => addPiece(rules, lane.power, lane.slots, enhancement, true),
        ),
      remove: (enhancement, boosted) => {
        const change = (lane: Lane) => removePiece(lane.slots, enhancement, boosted);
        apply(change, change);
      },
      boost: (enhancement, boosted) => {
        const change = (lane: Lane) => boostPiece(lane.slots, enhancement, boosted);
        apply(change, change);
      },
      // A suggestion none of which fits another power leaves that power's column alone.
      replace: (pieces) =>
        apply(
          (lane) => replacePieces(rules, lane.power, pieces),
          (lane) => {
            const fitted = replacePieces(rules, lane.power, pieces, true);
            return fitted.length > 0 ? fitted : lane.slots;
          },
        ),
    };
  };

  // One column's slotting into the others, as far as each power takes it.
  const copyToOthers = (index: number) => {
    setLanes((current) =>
      current.map((lane, i) =>
        i === index ? lane : { ...lane, slots: pasteSlots(rules, current[index].slots, lane.power).pasted },
      ),
    );
  };

  // One power: up to four slottings of it, lettered A to D, added and removed here.
  const letter = (index: number) => String.fromCharCode(65 + index);
  const others = lanes.length === 2 ? "the other column" : "the other columns";
  // The current slotting's panel takes one of the columns.
  const maxLanes = single ? columns - 1 : columns;
  const addLane = () => {
    setLanes((current) => [...current, start(powers[0])]);
    setActive(lanes.length);
  };
  const removeLane = (index: number) => {
    setLanes((current) => current.toSpliced(index, 1));
    setActive((current) => (current === index ? 0 : current > index ? current - 1 : current));
  };

  const accept = (lane: Lane) => {
    setHero({ slots: withPowerSlots(all, lane.power, lane.slots) });
    close();
  };

  const activeLane = lanes[active];
  // One power: the current slotting and each tried, so a quickslot any of them has is greyed out.
  const piecesOf = (view: LaneView) =>
    view.hero.slotsFor(powers[0]).flatMap((slot) => (slot.enhancement ? [slot.enhancement] : []));
  const slottingsNow = [
    { name: "Current", pieces: piecesOf(now) },
    ...views.map((view, index) => ({ name: letter(index), pieces: piecesOf(view) })),
  ];
  const activeOps = opsFor(active);
  const title = single
    ? `What to slot in ${powers[0].display_name}`
    : `Where to slot: ${powers.map((power) => power.display_name).join(", ")}`;

  return (
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
    <dialog className="picker compare" ref={dialog} onClose={onClose} onClick={onBackdrop} aria-label={title}>
      <header className="compare-header">
        <div className="compare-toolbar">
          <h2>{single ? "Pick what to slot" : "Pick where to slot"}</h2>
          {lanes.length > 1 && (
            <label
              className="compare-mirror"
              title="Each change to the column being edited is made in the others too, where the power takes it"
            >
              <input type="checkbox" checked={mirror} onChange={(event) => setMirror(event.target.checked)} />
              Copy changes to {single ? others : "every power"}
            </label>
          )}
          {single && lanes.length < maxLanes && (
            <button className="compare-add" title="Another copy of the slotting now, to change" onClick={addLane}>
              + Add a slotting
            </button>
          )}
          <HelpButton title="Comparing slottings" className="picker-help-button">
            <CompareGuide />
          </HelpButton>
          <button className="picker-close" title="Close" onClick={close}>
            ×
          </button>
        </div>
        <div className="compare-lanes">
          {single && (
            <section className="lane current">
              <div className="lane-head">
                <span className="lane-title">
                  <img src={`/atlas/powers/${powers[0].icon}`} width={24} height={24} alt="" />
                  <span className="lane-name">Current: {powers[0].display_name}</span>
                </span>
              </div>
              <SlotSockets hero={hero} power={powers[0]} size={28} />
              <DiversificationMeters levels={enhancementLevels(rules, powers[0], hero.slotsFor(powers[0]))} />
              <StatColumn rows={rows} stats={current} heading="Current" />
            </section>
          )}
          {lanes.map((lane, index) => {
            const view = views[index];
            const ops = opsFor(index);
            const isActive = index === active;
            return (
              <section className={`lane ${isActive ? "active" : ""}`} key={index}>
                <div className="lane-head">
                  <button
                    className="lane-title"
                    aria-pressed={isActive}
                    title={isActive ? "The catalog below edits this column" : "Edit this column"}
                    onClick={() => setActive(index)}
                  >
                    <img src={`/atlas/powers/${lane.power.icon}`} width={24} height={24} alt="" />
                    <span className="lane-name">
                      {single ? `${letter(index)}: ` : ""}
                      {lane.power.display_name}
                    </span>
                    <span className="lane-editing">{isActive ? "Editing" : "Edit"}</span>
                  </button>
                  {single && lanes.length > 1 && (
                    <button
                      className="lane-remove"
                      title="Stop considering this slotting"
                      onClick={() => removeLane(index)}
                    >
                      ×
                    </button>
                  )}
                </div>
                <SlotSockets hero={view.hero} power={lane.power} ops={ops} size={28} />
                <DiversificationMeters levels={enhancementLevels(rules, lane.power, view.hero.slotsFor(lane.power))} />
                {single ? (
                  <StatColumn rows={rows} stats={numbers[index]} against={current} heading="Here" />
                ) : (
                  <StatCompare now={powerNumbers(now, lane.power)} here={numbers[index]} />
                )}
                <BuildChanges before={totals} after={view.totals} />
                <div className="lane-actions">
                  <button className="lane-accept" onClick={() => accept(lane)}>
                    Use this
                  </button>
                  {lanes.length > 1 && (
                    <button
                      title="Put this column's pieces in the other columns, as far as their powers take them"
                      onClick={() => copyToOthers(index)}
                    >
                      {lanes.length === 2 && single ? `Copy to ${letter(1 - index)}` : "Copy to all"}
                    </button>
                  )}
                  <button
                    title="Back to the slotting in the build now"
                    onClick={() => setLane(index, start(lane.power).slots)}
                  >
                    Reset
                  </button>
                  <button title="Take everything out" onClick={() => setLane(index, [])}>
                    Clear
                  </button>
                </div>
              </section>
            );
          })}
        </div>
        <div className="compare-editing">
          <span className="compare-editing-label">
            Editing {single ? letter(active) : activeLane.power.display_name}
            {mirror ? `, copied to ${single ? others : "the others"} where it fits` : ""}
          </span>
          <Suggestions
            hero={views[active].hero}
            power={activeLane.power}
            apply={activeOps.replace}
            slottings={single ? slottingsNow : undefined}
          />
        </div>
      </header>
      <EnhancementCatalog
        hero={views[active].hero}
        power={activeLane.power}
        ops={activeOps}
        sortStat={sortStat}
        setSortStat={setSortStat}
      />
    </dialog>
  );
}
