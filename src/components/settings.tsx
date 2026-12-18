import { MouseEvent, useEffect, useRef, useState } from "react";

import { buildHash } from "../avro";
import type { SetHero } from "../builder.tsx";
import { Hero } from "../models";
import { ClickMode, Target, Totals } from "../models/totals.ts";
import { ArchetypeIcon, ArchetypePicker, PowersetPicker } from "./basics.tsx";
import { PopupContainer } from "./combo.tsx";
import { HelpButton, QuickstartGuide } from "./help.tsx";
import { withProblems } from "./problems.ts";
import { SetIcon } from "./powersets.tsx";

// How the build is looked at: none of it is saved in the link.
export interface View {
  mode: ClickMode;
  setMode: (mode: ClickMode) => void;
  fury: number;
  setFury: (fury: number) => void;
  target: Target;
  setTarget: (target: Target) => void;
}

interface SettingsProps {
  hero: Hero;
  setHero: SetHero;
  totals: Totals;
  view: View;
}

// The purple patch runs to +7; past that nothing hits.
const MAX_TARGET = 7;
// The biggest area powers' target cap (Eclipse, Thunder Strike); most stop at 10.
const MAX_FOES = 16;

function ClickBuffs({ view: { mode, setMode } }: { view: View }) {
  return (
    <div className="settings-row" role="radiogroup" aria-label="Click buffs">
      <span className="settings-label">Click buffs</span>
      {(["perma", "average"] as const).map((each) => (
        <button
          key={each}
          role="radio"
          aria-checked={mode === each}
          className={`settings-choice ${mode === each ? "selected" : ""}`}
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
  );
}

// Which foes hit chances are rated against, +0 to +7, and whether it's incarnate content,
// where Destiny's and Lore's level shifts count as well as Alpha's.
function Foes({ hero, totals, view: { target, setTarget } }: { hero: Hero; totals: Totals; view: View }) {
  const shiftsInTrials = hero.levelShift(true) > hero.levelShift(false);
  return (
    <>
      <label className="settings-row" title="How many levels above you the foes are that hit chances are rated against">
        <span className="settings-label">Foes level</span>
        <input
          type="range"
          min={0}
          max={MAX_TARGET}
          value={target.level}
          onChange={(event) => setTarget({ ...target, level: Number(event.target.value) })}
        />
        <span className="settings-value">+{target.level}</span>
      </label>
      {totals.levelShift > 0 && (
        <div className="settings-note">
          Level shift +{totals.levelShift}: fought as +{Math.max(0, target.level - totals.levelShift)}
        </div>
      )}
      <label
        className="settings-row"
        title="For what comes once per foe: Consume Psyche's regeneration, Energy Drain's defense, Hybrid Melee's resistance"
      >
        <span className="settings-label">Foes around</span>
        <input
          type="range"
          min={0}
          max={MAX_FOES}
          value={target.foes}
          onChange={(event) => setTarget({ ...target, foes: Number(event.target.value) })}
        />
        <span className="settings-value">{target.foes}</span>
      </label>
      {shiftsInTrials && (
        <label
          className="settings-row"
          title="Destiny's and Lore's level shifts only work in incarnate content: trials, Dark Astoria and the like"
        >
          <span className="settings-label" />
          <input
            type="checkbox"
            checked={target.incarnateContent}
            onChange={(event) => setTarget({ ...target, incarnateContent: event.target.checked })}
          />
          Incarnate content
        </label>
      )}
    </>
  );
}

// A new, empty build: a plain link to the builder without a build in it, so it can open in
// a new tab as well. Back returns to this build.
function NewBuild() {
  return (
    <div className="settings-row">
      <a className="settings-choice" href={window.location.pathname} title="Start over with an empty build">
        Reset build
      </a>
    </div>
  );
}

// The build without its enhancements, keeping the powers: a link, so it can open in a new tab
// as well. Back puts them back.
function RemoveEnhancements({ hero, onDone }: { hero: Hero; onDone: () => void }) {
  const empty = hero.slots.length === 0;
  return (
    <div className="settings-row">
      <a
        className={`settings-choice ${empty ? "disabled" : ""}`}
        href={window.location.pathname + buildHash({ ...hero.serialize(), slots: [] })}
        aria-disabled={empty}
        title="Take every enhancement out of the build, keeping its powers. Back puts them back"
        onClick={(event) => (empty ? event.preventDefault() : onDone())}
      >
        Remove all enhancements
      </a>
    </div>
  );
}

// Fills in the rest of the build around what's picked: pools, epic, powers and slotting, from
// what popular builds do. Picked powers and slotting stay (powers may move to other picks).
// The builder and its numbers load only when asked for. Back undoes it, like any change.
function BasicBuild({ hero, setHero, onDone }: { hero: Hero; setHero: SetHero; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const make = async () => {
    setBusy(true);
    try {
      const [{ autoBuild }, { buildStats }] = await Promise.all([
        import("../models/autobuild.ts"),
        import("../data/autobuild.ts"),
      ]);
      // Let "Building…" show before the build takes the page for a moment.
      await new Promise((resolve) => setTimeout(resolve, 0));
      const build = autoBuild(hero.rules, buildStats, hero);
      if (build) {
        setHero({ powersets: build.powersets, powers: build.powers, slots: build.slots });
        onDone();
      }
    } finally {
      setBusy(false);
    }
  };
  // Like canAutoBuild, without loading the builder for it.
  const ready = [hero.primary, hero.secondary].every((set) => set && !hero.validation.powersets.has(set));
  return (
    <div className="settings-row">
      <button
        className="settings-choice"
        disabled={!ready || busy}
        title={
          ready
            ? "Fill in the pools, epic, powers and slotting around what you've picked, the way popular builds do"
            : "Choose a primary and secondary powerset that can go together first"
        }
        onClick={make}
      >
        {busy ? "Building…" : "Make a basic build"}
      </button>
    </div>
  );
}

function Fury({ view: { fury, setFury } }: { view: View }) {
  return (
    <label className="settings-row" title="Brutes do more damage the more Fury they have (0 to 100)">
      <span className="settings-label">Fury</span>
      <input
        type="range"
        className="settings-fury"
        min={0}
        max={100}
        value={fury}
        onChange={(event) => setFury(Number(event.target.value))}
      />
      <span className="settings-value">{fury}</span>
    </label>
  );
}

// The build's name, saved in the link once it's typed (Enter, or leaving the field) rather
// than at every key: each save is a step for Back to go through, and redoes the numbers.
function NameField({ hero, setHero }: { hero: Hero; setHero: SetHero }) {
  const [name, setName] = useState(hero.name);
  // A name from elsewhere (Back, or a link opened over this one) replaces what's typed.
  const [saved, setSaved] = useState(hero.name);
  if (hero.name !== saved) {
    setSaved(hero.name);
    setName(hero.name);
  }
  const save = () => {
    if (name !== hero.name) {
      setHero({ name });
    }
  };
  return (
    <input
      className="hero-name"
      value={name}
      onChange={(event) => setName(event.target.value)}
      onBlur={save}
      onKeyDown={(event) => event.key === "Enter" && save()}
      maxLength={20}
      placeholder="Name"
      aria-label="Name"
    />
  );
}

// Everything about the build that isn't its powers and slotting (name, archetype,
// powersets), and the ways of looking at it (click buffs, foes, Fury).
export function SettingsDialog({ hero, setHero, totals, view, onClose }: SettingsProps & { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  const onBackdrop = (event: MouseEvent<HTMLDialogElement>) => {
    if (event.target === dialog.current) {
      dialog.current?.close();
    }
  };
  return (
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
    <dialog className="settings" ref={dialog} onClose={onClose} onClick={onBackdrop} aria-label="Build settings">
      <PopupContainer.Provider value={dialog}>
        <header className="settings-header">
          <h2>Build settings</h2>
          <button className="picker-close" title="Close" onClick={() => dialog.current?.close()}>
            ×
          </button>
        </header>
        <section>
          <h3>Character</h3>
          <div className="basics">
            <NameField hero={hero} setHero={setHero} />
            <ArchetypePicker hero={hero} setHero={setHero} />
            <PowersetPicker hero={hero} setHero={setHero} />
          </div>
        </section>
        {hero.archetype && (
          <section>
            <h3>View</h3>
            <ClickBuffs view={view} />
            <Foes hero={hero} totals={totals} view={view} />
            {!!hero.archetype.limits.fury_damage && <Fury view={view} />}
          </section>
        )}
        {hero.archetype && (
          <section>
            <BasicBuild hero={hero} setHero={setHero} onDone={() => dialog.current?.close()} />
            <RemoveEnhancements hero={hero} onDone={() => dialog.current?.close()} />
            <NewBuild />
          </section>
        )}
      </PopupContainer.Provider>
    </dialog>
  );
}

// The build at a glance at the top of the sidebar: its archetype and powersets as icons on
// one line (the name is in the page title). It and the menu button open the settings; the ?
// opens the quickstart guide.
export default function BuildSummary({ hero, onOpen }: { hero: Hero; onOpen: () => void }) {
  return (
    <div className="build-summary">
      <button className="build-summary-main" title="Build settings" onClick={onOpen}>
        <span className="build-summary-sets">
          {hero.archetype ? (
            <>
              <span className="build-summary-set" title={hero.archetype.display_name}>
                <ArchetypeIcon archetype={hero.archetype} size={26} />
              </span>
              {hero.powersets.map((set) => (
                <span
                  key={set.name}
                  className={`build-summary-set ${hero.validation.powersets.has(set) ? "invalid" : ""}`}
                  title={withProblems(set.display_name, hero.validation.powersets.get(set))}
                >
                  <SetIcon set={set} size={26} />
                </span>
              ))}
            </>
          ) : (
            <span className="build-summary-empty">Choose an archetype and powersets</span>
          )}
        </span>
      </button>
      <HelpButton title="Quickstart guide">
        <QuickstartGuide />
      </HelpButton>
      <button className="build-summary-menu" title="Build settings" aria-label="Build settings" onClick={onOpen}>
        <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden>
          <path d="M3 5h14M3 10h14M3 15h14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </button>
    </div>
  );
}
