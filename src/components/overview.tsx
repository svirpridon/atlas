import { Fragment, KeyboardEvent, MouseEvent, useMemo, useRef, useState } from "react";

import { Hero } from "../models";
import { AttackFigures, Chain, SINGLE_RESISTANCE, attackChains } from "../models/chains.ts";
import { DAMAGE_TYPES, POSITIONS, Totals } from "../models/totals.ts";

// The character overview: the whole build's numbers (what the in-game Combat Attributes
// window shows). Beside the powers on a wide window; on a narrow one, a summary bar that
// opens it as a sheet from the bottom.

// Defense past this is where even-level foes' attacks hit as rarely as they can.
const SOFT_CAP = 0.45;

// A cap is only worth showing once it's reached.
const capped = (value: number, cap: number) => (value >= cap - 1e-6 ? `capped ${cap.toFixed(0)}` : undefined);

const percent = (value: number, digits = 1) => `${(value * 100).toFixed(digits)}%`;
const plus = (value: number) => `${value >= 0 ? "+" : ""}${percent(value)}`;

// The same for damage and recharge, whose caps count the base (7 is +600%).
const cappedBuff = (value: number, cap: number | undefined) =>
  cap !== undefined && value >= cap - 1 - 1e-6 ? `capped +${percent(cap - 1, 0)}` : undefined;

// What makes up a stat, for a tooltip: one source per line, biggest first.
function breakdown(totals: Totals, stats: Array<string>, format: (value: number) => string = percent): string {
  const lines = stats
    .flatMap((stat) => totals.sources.get(stat) ?? [])
    .sort((a, b) => b.value - a.value)
    .map(({ label, value }) => `${format(value)}  ${label}`);
  return lines.length ? lines.join("\n") : "Nothing in the build adds to this";
}

// The same sources, for an expanded row: biggest first.
function Sources({ totals, stats, note }: { totals: Totals; stats: Array<string>; note?: string }) {
  const sources = stats.flatMap((stat) => totals.sources.get(stat) ?? []).sort((a, b) => b.value - a.value);
  return (
    <ul className="overview-sources">
      {sources.length === 0 && <li className="none">Nothing in the build adds to this</li>}
      {sources.map(({ label, value }, i) => (
        <li key={i}>
          <span title={label}>{label}</span>
          <span className="value">{percent(value)}</span>
        </li>
      ))}
      {note && <li className="none">{note}</li>}
    </ul>
  );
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

type Chains = ReturnType<typeof attackChains>;

// What an attack chain is made of, for an opened DPS row: each attack's and aura's share,
// then the chain as it runs.
function ChainParts({ chain }: { chain: Chain }) {
  const parts = [...chain.attacks, ...chain.auras];
  return (
    <ul className="overview-sources">
      {parts.length === 0 && <li className="none">No attacks in the build</li>}
      {parts.map(({ power, dps, perMinute }) => (
        <li key={power.full_name}>
          <span title={`${power.display_name}: ${perMinute.toFixed(1)} times a minute`}>{power.display_name}</span>
          <span className="value">{dps.toFixed(1)}</span>
        </li>
      ))}
      {(chain.debuff > 0.0005 || chain.procRecharge > 0.0005) && (
        <li className="none">
          {[
            chain.debuff > 0.0005 && `Foes' resistance −${percent(chain.debuff)}`,
            chain.procRecharge > 0.0005 && `proc recharge +${percent(chain.procRecharge, 0)}`,
          ]
            .filter(Boolean)
            .join(", ")}
        </li>
      )}
      {chain.sequence.length > 0 && (
        <>
          <li className="none overview-chain">{chain.sequence.map((power) => power.display_name).join(" › ")}</li>
          {chain.whenUp.length > 0 && (
            <li className="none overview-chain">
              {chain.whenUp.map((power) => power.display_name).join(", ")} when up
            </li>
          )}
          <li className="none">Lap {chain.lap.toFixed(1)} seconds</li>
        </>
      )}
    </ul>
  );
}

function chainTitle(chain: Chain, foes: string, totals: Totals): string {
  const idle = chain.idle > 0.005 ? `, waiting ${percent(chain.idle, 0)} of the time` : "";
  const extras = [
    chain.debuff > 0.0005 && `their resistance ${percent(chain.debuff)} lower on average`,
    chain.procRecharge > 0.0005 && `+${percent(chain.procRecharge, 0)} recharge from procs on average`,
  ].filter(Boolean);
  return (
    `Damage a second ${foes} +${totals.target.level}, using the attacks in the order that does the most${idle}. ` +
    "Counts hit chance, the purple patch, procs' average and damage auras that are on" +
    (extras.length ? `; ${extras.join(", ")}` : "") +
    ". Click to see the chain."
  );
}

// Ways to sort the attack table: by a column, most first.
const ATTACK_COLUMNS = [
  { key: "damage", label: "Dmg", title: "Damage a use does", get: (attack: AttackFigures) => attack.damage },
  {
    key: "dpa",
    label: "DPA",
    title: "Damage per second of animation: what it adds to a chain",
    get: (attack: AttackFigures) => attack.damage / attack.cast,
  },
  {
    key: "dpc",
    label: "DPC",
    title: "Damage per second of its cycle (animation and recharge): its damage a second used whenever it's up",
    get: (attack: AttackFigures) => attack.damage / attack.cycle,
  },
] as const;
type AttackColumn = (typeof ATTACK_COLUMNS)[number]["key"];

// Every attack in the build, against one foe or a crowd, sortable by each column. Attacks the
// chain doesn't use are dimmed.
function AttackTable({ chains }: { chains: NonNullable<Chains> }) {
  const [foes, setFoes] = useState<"single" | "area">("single");
  const [sort, setSort] = useState<{ key: AttackColumn | "name"; ascending: boolean }>({
    key: "damage",
    ascending: false,
  });
  const chain = chains[foes];
  const used = new Set([...chain.sequence, ...chain.whenUp]);
  const column = ATTACK_COLUMNS.find((each) => each.key === sort.key);
  const rows = [...chain.everyAttack].sort((a, b) => {
    const order = column ? column.get(a) - column.get(b) : a.power.display_name.localeCompare(b.power.display_name);
    return sort.ascending ? order : -order;
  });
  // A click sorts by the column, most first (names A to Z); another click turns it around.
  const sortBy = (key: AttackColumn | "name") =>
    setSort((prev) => ({ key, ascending: prev.key === key ? !prev.ascending : key === "name" }));
  const heading = (key: AttackColumn | "name", label: string, title: string) => (
    <th
      key={key}
      className={`sortable ${sort.key === key ? (sort.ascending ? "ascending" : "descending") : ""}`}
      title={`${title}. Click to sort`}
      aria-sort={sort.key === key ? (sort.ascending ? "ascending" : "descending") : "none"}
    >
      <button onClick={() => sortBy(key)}>{label}</button>
    </th>
  );
  if (chain.everyAttack.length === 0) {
    return null;
  }
  return (
    <>
      <div className="attack-foes" role="group" aria-label="Attacks against">
        {(
          [
            ["single", "One foe"],
            ["area", "Crowd"],
          ] as const
        ).map(([key, label]) => (
          <button key={key} className={foes === key ? "selected" : ""} onClick={() => setFoes(key)}>
            {label}
          </button>
        ))}
      </div>
      <table className="overview-table attack-table">
        <thead>
          <tr>
            {heading("name", "Attack", "The attack")}
            {ATTACK_COLUMNS.map(({ key, label, title }) => heading(key, label, title))}
          </tr>
        </thead>
        <tbody>
          {rows.map((attack) => (
            <tr
              key={attack.power.full_name}
              className={used.has(attack.power) ? "" : "unused"}
              title={used.has(attack.power) ? undefined : "Not in the chain"}
            >
              <th>{attack.power.display_name}</th>
              {ATTACK_COLUMNS.map(({ key, get }) => (
                <td key={key}>{get(attack).toFixed(key === "damage" ? 0 : 1)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

// Section titles open and close their sections; which are closed is remembered in this browser.
const CLOSED_KEY = "atlas.overview.closed";
function storedClosed(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(CLOSED_KEY) ?? "[]") as Array<string>);
  } catch {
    return new Set();
  }
}

function Section({
  title,
  closed,
  onToggle,
  children,
}: {
  title: string;
  closed: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <section className={closed ? "closed" : ""}>
      <h3>
        <button className="section-toggle" aria-expanded={!closed} onClick={onToggle}>
          {title}
        </button>
      </h3>
      {!closed && children}
    </section>
  );
}

function Panel({ hero, totals, chains }: { hero: Hero; totals: Totals; chains: Chains }) {
  const limits = hero.archetype?.limits;
  // Endurance gained each second with the toggles that are on running.
  const net = totals.endurancePerSecond - totals.enduranceUse;
  // Attacks are checked against the better of their damage type's defense and their
  // position's: show which way this build leans.
  const bestTyped = Math.max(...DAMAGE_TYPES.map((type) => totals.defense[type]));
  const bestPositional = Math.max(...POSITIONS.map((type) => totals.defense[type]));
  const defenseClass = (value: number) => (value >= SOFT_CAP ? "capped" : "");
  // Rows opened to show what adds up to them, by position or damage type.
  const [open, setOpen] = useState<Set<string>>(new Set());
  const toggle = (key: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (!next.delete(key)) {
        next.add(key);
      }
      return next;
    });
  const [closed, setClosed] = useState<Set<string>>(storedClosed);
  const section = (title: string) => ({
    title,
    closed: closed.has(title),
    onToggle: () =>
      setClosed((prev) => {
        const next = new Set(prev);
        if (!next.delete(title)) {
          next.add(title);
        }
        try {
          localStorage.setItem(CLOSED_KEY, JSON.stringify([...next]));
        } catch {
          // Not remembered, then.
        }
        return next;
      }),
  });
  // An expandable row: a click (or Enter or Space) opens or closes it.
  const opener = (key: string) => ({
    className: `expandable ${open.has(key) ? "open" : ""}`,
    tabIndex: 0,
    "aria-expanded": open.has(key),
    onClick: () => toggle(key),
    onKeyDown: (event: KeyboardEvent) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        toggle(key);
      }
    },
  });
  return (
    <div className="overview-panel">
      <Section {...section("Offense")}>
        <Row label="Accuracy" value={plus(totals.accuracy)} title={breakdown(totals, ["Accuracy"])} />
        <Row label="To Hit" value={plus(totals.toHit)} title={breakdown(totals, ["To Hit"])} />
        <Row
          label="Damage"
          value={plus(totals.damage)}
          detail={cappedBuff(totals.damage, limits?.damage_cap)}
          title={breakdown(totals, ["Damage"])}
        />
        <Row
          label="Recharge"
          value={plus(totals.recharge)}
          detail={cappedBuff(totals.recharge, limits?.recharge_cap)}
          title={breakdown(totals, ["Recharge"])}
        />
      </Section>

      {chains && (
        <Section {...section("DPS")}>
          {(
            [
              ["single", "ST DPS", chains.single, `to one foe with ${SINGLE_RESISTANCE * 100}% resistance,`],
              ["area", "AoE DPS", chains.area, "to a crowd that fills every area attack,"],
            ] as const
          ).map(([key, label, chain, foes]) => (
            <Fragment key={key}>
              <div
                {...opener(key)}
                className={`overview-row ${opener(key).className}`}
                role="button"
                title={open.has(key) ? undefined : chainTitle(chain, foes, totals)}
              >
                <span className="overview-label">{label}</span>
                <span className="overview-value">{chain.dps.toFixed(1)}</span>
              </div>
              {open.has(key) && <ChainParts chain={chain} />}
            </Fragment>
          ))}
          <AttackTable chains={chains} />
        </Section>
      )}

      <Section {...section("Health and endurance")}>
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
          title={`${plus(totals.regeneration)} regeneration\n\n${breakdown(totals, ["Regeneration"])}`}
        />
        <Row
          label="Max endurance"
          value={totals.maxEndurance.toFixed(1)}
          title={breakdown(totals, ["Max endurance"], (value) => value.toFixed(1))}
        />
        <Row
          label="Recovery"
          value={`${totals.endurancePerSecond.toFixed(2)}/s`}
          title={`${plus(totals.recovery)} recovery\n\n${breakdown(totals, ["Recovery"])}`}
        />
        <Row
          label="Net endurance"
          value={`${net >= 0 ? "+" : ""}${net.toFixed(2)}/s`}
          title={`Recovery ${totals.endurancePerSecond.toFixed(2)}/s, less ${totals.enduranceUse.toFixed(2)}/s for the toggles that are on`}
        />
      </Section>

      <Section {...section("Positional")}>
        <table className={`overview-table ${bestPositional > bestTyped ? "leading" : ""}`}>
          <tbody>
            {POSITIONS.map((type) => {
              const stats = [`Defense (${type})`, "Defense (All)"];
              return (
                <Fragment key={type}>
                  <tr {...opener(type)} title={open.has(type) ? undefined : breakdown(totals, stats)}>
                    <th>{type}</th>
                    <td className={defenseClass(totals.defense[type])}>{percent(totals.defense[type])}</td>
                  </tr>
                  {open.has(type) && (
                    <tr className="overview-expanded">
                      <td colSpan={2}>
                        <Sources totals={totals} stats={stats} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </Section>

      <Section {...section("Damage type")}>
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
              const defenseStats = [`Defense (${type})`, "Defense (All)"];
              const resistanceStats = [`Resistance (${type})`];
              const capNote = over
                ? `Capped at ${percent(totals.resistanceCap, 0)} (${percent(totals.resistanceUncapped[type])} in all)`
                : undefined;
              const shut = !open.has(type);
              return (
                <Fragment key={type}>
                  <tr {...opener(type)}>
                    <td
                      className={`${defenseClass(totals.defense[type])} ${bestTyped >= bestPositional ? "" : "trailing"}`}
                      title={shut ? breakdown(totals, defenseStats) : undefined}
                    >
                      {percent(totals.defense[type])}
                    </td>
                    <th>{type}</th>
                    <td
                      className={resistance >= totals.resistanceCap - 1e-9 ? "capped" : ""}
                      title={shut ? breakdown(totals, resistanceStats) + (capNote ? `\n${capNote}` : "") : undefined}
                    >
                      {percent(resistance)}
                    </td>
                  </tr>
                  {!shut && (
                    <tr className="overview-expanded">
                      <td colSpan={3}>
                        <div className="overview-split">
                          <div>
                            <div className="overview-split-head">Defense</div>
                            <Sources totals={totals} stats={defenseStats} />
                          </div>
                          <div>
                            <div className="overview-split-head">Resistance</div>
                            <Sources totals={totals} stats={resistanceStats} note={capNote} />
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </Section>
    </div>
  );
}

// The few numbers people check first, for the narrow-window summary bar.
function summary(totals: Totals): string {
  const defense = Math.max(...[...DAMAGE_TYPES, ...POSITIONS].map((type) => totals.defense[type]));
  const resistance = Math.max(...DAMAGE_TYPES.map((type) => totals.resistance[type]));
  return `Def ${percent(defense, 0)} · Res ${percent(resistance, 0)} · Rech ${plus(totals.recharge)} · ${totals.maxHP.toFixed(0)} HP`;
}

export default function Overview({ hero, totals }: { hero: Hero; totals: Totals }) {
  const sheet = useRef<HTMLDialogElement>(null);
  const chains = useMemo(() => attackChains(hero, totals), [hero, totals]);
  if (!hero.archetype) {
    return null;
  }
  return (
    <>
      <aside className="overview">
        <Panel hero={hero} totals={totals} chains={chains} />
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
        <Panel hero={hero} totals={totals} chains={chains} />
      </dialog>
    </>
  );
}
