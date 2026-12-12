import { MouseEvent, useRef } from "react";

import { Hero } from "../models";
import { ClickMode, DAMAGE_TYPES, POSITIONS, Totals } from "../models/totals.ts";

// The character overview: the whole build's numbers (what the in-game Combat Attributes
// window shows). Beside the powers on a wide window; on a narrow one, a summary bar that
// opens it as a sheet from the bottom.

// Defense past this is where even-level foes' attacks hit as rarely as they can.
const SOFT_CAP = 0.45;

// A cap is only worth showing once it's reached.
const capped = (value: number, cap: number) => (value >= cap - 1e-6 ? `capped ${cap.toFixed(0)}` : undefined);

const percent = (value: number, digits = 1) => `${(value * 100).toFixed(digits)}%`;
const plus = (value: number) => `${value >= 0 ? "+" : ""}${percent(value)}`;

// What makes up a stat, for a tooltip: one source per line, biggest first.
function breakdown(totals: Totals, stats: Array<string>, format: (value: number) => string = percent): string {
  const lines = stats
    .flatMap((stat) => totals.sources.get(stat) ?? [])
    .sort((a, b) => b.value - a.value)
    .map(({ label, value }) => `${format(value)}  ${label}`);
  return lines.length ? lines.join("\n") : "Nothing in the build adds to this";
}

function Row({ label, value, detail, title }: { label: string; value: string; detail?: string; title?: string }) {
  return (
    <div className="overview-row" title={title}>
      <span className="overview-label">{label}</span>
      <span className="overview-value">{value}</span>
      {detail !== undefined && <span className="overview-detail">{detail}</span>}
    </div>
  );
}

export interface View {
  mode: ClickMode;
  setMode: (mode: ClickMode) => void;
  fury: number;
  setFury: (fury: number) => void;
}

function Panel({ hero, totals, view }: { hero: Hero; totals: Totals; view: View }) {
  const { mode, setMode, fury, setFury } = view;
  const limits = hero.archetype?.limits;
  const toHitBase = limits?.to_hit_base ?? 0.75;
  // Endurance gained each second with the toggles that are on running.
  const net = totals.endurancePerSecond - totals.enduranceUse;
  // Attacks are checked against the better of their damage type's defense and their
  // position's: show which way this build leans.
  const bestTyped = Math.max(...DAMAGE_TYPES.map((type) => totals.defense[type]));
  const bestPositional = Math.max(...POSITIONS.map((type) => totals.defense[type]));
  const defenseClass = (value: number) => (value >= SOFT_CAP ? "capped" : "");
  return (
    <div className="overview-panel">
      <div className="overview-mode" role="radiogroup" aria-label="Click powers">
        <span>Click buffs:</span>
        {(["perma", "average"] as const).map((each) => (
          <button
            key={each}
            role="radio"
            aria-checked={mode === each}
            className={mode === each ? "selected" : ""}
            title={
              each === "perma"
                ? "Count buffs like Hasten and Build Up as always running"
                : "Count buffs like Hasten and Build Up by how much of the time they run"
            }
            onClick={() => setMode(each)}
          >
            {each === "perma" ? "Perma" : "Averaged"}
          </button>
        ))}
      </div>

      {!!limits?.fury_damage && (
        <label className="overview-fury" title="Brutes do more damage the more Fury they have (0 to 100)">
          <span>Fury:</span>
          <input
            type="range"
            min={0}
            max={100}
            value={fury}
            onChange={(event) => setFury(Number(event.target.value))}
          />
          <span className="overview-fury-value">{fury}</span>
        </label>
      )}

      <section>
        <h3>Offense</h3>
        <Row label="Accuracy" value={plus(totals.accuracy)} title={breakdown(totals, ["Accuracy"])} />
        <Row
          label="To Hit"
          value={plus(totals.toHit)}
          detail={`base ${percent(toHitBase, 0)}`}
          title={breakdown(totals, ["To Hit"])}
        />
        <Row
          label="Damage"
          value={plus(totals.damage)}
          detail={
            limits && totals.damage >= limits.damage_cap - 1 - 1e-6
              ? `capped +${percent(limits.damage_cap - 1, 0)}`
              : undefined
          }
          title={breakdown(totals, ["Damage"])}
        />
        <Row
          label="Recharge"
          value={plus(totals.recharge)}
          detail={
            limits && totals.recharge >= limits.recharge_cap - 1 - 1e-6
              ? `capped +${percent(limits.recharge_cap - 1, 0)}`
              : undefined
          }
          title={breakdown(totals, ["Recharge"])}
        />
      </section>

      <section>
        <h3>Health and endurance</h3>
        <Row
          label="Max HP"
          value={totals.maxHP.toFixed(0)}
          detail={capped(totals.maxHP, totals.hpCap)}
          title={breakdown(totals, ["Max HP"], (value) => value.toFixed(1))}
        />
        <Row
          label="Absorb"
          value={totals.absorb.toFixed(0)}
          detail={capped(totals.absorb, totals.absorbCap)}
          title={breakdown(totals, ["Absorb"], (value) => value.toFixed(1))}
        />
        <Row
          label="Regeneration"
          value={`${totals.hpPerSecond.toFixed(2)} HP/s`}
          detail={plus(totals.regeneration)}
          title={breakdown(totals, ["Regeneration"])}
        />
        <Row
          label="Max endurance"
          value={totals.maxEndurance.toFixed(1)}
          title={breakdown(totals, ["Max endurance"], (value) => value.toFixed(1))}
        />
        <Row
          label="Recovery"
          value={`${totals.endurancePerSecond.toFixed(2)}/s`}
          detail={plus(totals.recovery)}
          title={breakdown(totals, ["Recovery"])}
        />
        <Row
          label="Net endurance"
          value={`${net >= 0 ? "+" : ""}${net.toFixed(2)}/s`}
          title={`Recovery ${totals.endurancePerSecond.toFixed(2)}/s, less ${totals.enduranceUse.toFixed(2)}/s for the toggles that are on`}
        />
      </section>

      <section>
        <h3>Positional</h3>
        <table className={`overview-table ${bestPositional > bestTyped ? "leading" : ""}`}>
          <tbody>
            {POSITIONS.map((type) => (
              <tr key={type} title={breakdown(totals, [`Defense (${type})`, "Defense (All)"])}>
                <th>{type}</th>
                <td className={defenseClass(totals.defense[type])}>{percent(totals.defense[type])}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section>
        <h3>Damage type</h3>
        <table className="overview-table typed">
          <thead>
            <tr>
              <th>Defense</th>
              <th />
              <th>Resistance</th>
            </tr>
          </thead>
          <tbody>
            {DAMAGE_TYPES.map((type) => {
              const resistance = totals.resistance[type];
              const over = totals.resistanceUncapped[type] > totals.resistanceCap + 1e-9;
              return (
                <tr key={type}>
                  <td
                    className={`${defenseClass(totals.defense[type])} ${bestTyped >= bestPositional ? "" : "trailing"}`}
                    title={breakdown(totals, [`Defense (${type})`, "Defense (All)"])}
                  >
                    {percent(totals.defense[type])}
                  </td>
                  <th>{type}</th>
                  <td
                    className={resistance >= totals.resistanceCap - 1e-9 ? "capped" : ""}
                    title={
                      breakdown(totals, [`Resistance (${type})`]) +
                      (over
                        ? `\nCapped at ${percent(totals.resistanceCap, 0)} (${percent(totals.resistanceUncapped[type])} in all)`
                        : "")
                    }
                  >
                    {percent(resistance)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </div>
  );
}

// The few numbers people check first, for the narrow-window summary bar.
function summary(totals: Totals): string {
  const defense = Math.max(...[...DAMAGE_TYPES, ...POSITIONS].map((type) => totals.defense[type]));
  const resistance = Math.max(...DAMAGE_TYPES.map((type) => totals.resistance[type]));
  return `Def ${percent(defense, 0)} · Res ${percent(resistance, 0)} · Rech ${plus(totals.recharge)} · ${totals.maxHP.toFixed(0)} HP`;
}

export default function Overview({ hero, totals, view }: { hero: Hero; totals: Totals; view: View }) {
  const sheet = useRef<HTMLDialogElement>(null);
  if (!hero.archetype) {
    return null;
  }
  return (
    <>
      <aside className="overview">
        <Panel hero={hero} totals={totals} view={view} />
      </aside>
      {/* Narrow windows: a bar along the bottom that opens the overview as a sheet. */}
      <button className="overview-bar" onClick={() => sheet.current?.showModal()}>
        {summary(totals)} <span className="overview-bar-more">Details ▴</span>
      </button>
      {/* A click on the backdrop closes it; Escape does too, as for any modal dialog. */}
      {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions */}
      <dialog
        className="overview-sheet"
        ref={sheet}
        aria-label="Character overview"
        onClick={(event: MouseEvent<HTMLDialogElement>) => event.target === sheet.current && sheet.current?.close()}
      >
        <button className="overview-sheet-close" title="Close" onClick={() => sheet.current?.close()}>
          ×
        </button>
        <Panel hero={hero} totals={totals} view={view} />
      </dialog>
    </>
  );
}
