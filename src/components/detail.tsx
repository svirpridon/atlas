import { useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { Hero } from "../models";
import { powerStats } from "../models/stats.ts";
import type { Totals } from "../models/totals.ts";
import { BoostSet, Power, PowerType } from "../rules";
import type { BonusInstance } from "../models/setbonuses.ts";
import { StatTable, bonusSummary, globalBuffs } from "./enhancements.tsx";
import { pieceLabel, setName } from "./labels.ts";
import { powerIcon } from "./paths.ts";

// Hover details for a power, in the space right of the power list on a wide window: the
// power's numbers in a card that points at its bar, with the powers above and below it
// smaller and dimmer the further they are, like a dock magnifying the icon under the pointer and its neighbors.

// How many neighbors show either side: more than fit on the screen, so moving to the next
// power slides cards in from past the window's edge rather than popping them in.
const REACH = 6;

// Each neighbor's size and opacity by its distance from the hovered power.
const ZOOM = [1, 0.92, 0.85, 0.78, 0.7, 0.64, 0.58];
const FADE = [1, 0.8, 0.62, 0.45, 0.3, 0.2, 0.12];

// Each card's name for view transitions, so moving to the next power glides the cards to
// their new places (see index.css) rather than redrawing them there.
const transitionName = (power: Power) => `detail-${power.full_name.replace(/[^A-Za-z0-9_-]/g, "_")}`;

// The hovered power, changed with a view transition where the browser has them: one at a
// time, catching up to wherever the pointer is when each finishes.
export function useHoveredPower(): [Power | null, (power: Power | null) => void] {
  const [hovered, setHovered] = useState<Power | null>(null);
  const [hover] = useState(() => {
    let shown: Power | null = null;
    let latest: Power | null = null;
    let running = false;
    function step() {
      const previous = shown;
      const next = latest;
      running = false;
      if (next === previous) {
        return;
      }
      shown = next;
      // Gliding is only between two powers' cards; showing and hiding them just happen.
      const smooth =
        previous &&
        next &&
        typeof document.startViewTransition === "function" &&
        !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (!smooth) {
        setHovered(next);
        return;
      }
      running = true;
      document.startViewTransition(() => flushSync(() => setHovered(next))).finished.finally(step);
    }
    return (power: Power | null) => {
      latest = power;
      if (!running) {
        step();
      }
    };
  });
  return [hovered, hover];
}

// Where a power is in the list: its pick's level, or inherent.
function placeOf(hero: Hero, power: Power): string {
  const pick = hero.picks.indexOf(power);
  return pick >= 0 ? `Level ${hero.rules.power_levels[pick]}` : "Inherent";
}

function kindOf(hero: Hero, power: Power): string {
  switch (power.type) {
    case PowerType.Toggle:
      return hero.isOn(power) ? "Toggle, on" : "Toggle, off";
    case PowerType.Auto:
      return "Auto";
    case PowerType.Click:
      return power.timedBuff ? (hero.isOn(power) ? "Click, used" : "Click, not used") : "Click";
    default:
      return "";
  }
}

function Header({ hero, power }: { hero: Hero; power: Power }) {
  const set = hero.powersets.find((each) => each._powers.includes(power));
  return (
    <div className="detail-header">
      <img src={powerIcon(power)} width={36} height={36} alt="" />
      <div>
        <h3>{power.display_name}</h3>
        <div className="detail-meta">
          {[set?.display_name, placeOf(hero, power), kindOf(hero, power)].filter(Boolean).join(" · ")}
        </div>
      </div>
    </div>
  );
}

// The set bonuses the power's slotting earns, by set: how many pieces each needs (or the
// unique piece that gives it) and what it adds. Bonuses past the rule of five are dimmed.
function SetBonuses({ hero, power }: { hero: Hero; power: Power }) {
  const bySet = new Map<BoostSet, Array<BonusInstance>>();
  for (const instance of hero.setBonuses) {
    if (instance.power === power) {
      bySet.set(instance.set, [...(bySet.get(instance.set) ?? []), instance]);
    }
  }
  if (bySet.size === 0) {
    return null;
  }
  const label = ({ bonus, piece }: BonusInstance) =>
    piece?.enhancement ? pieceLabel(piece.enhancement.pieceName) : `${bonus.min_boosts}`;
  return (
    <div className="detail-bonuses">
      <h4>Set bonuses</h4>
      {[...bySet].map(([set, instances]) => (
        <div key={set.name}>
          <div className="bonus-title" title={set.display_name}>
            {setName(set.display_name)} <small>({instances[0].pieces.length} slotted)</small>
          </div>
          {instances.map((instance) => (
            <div
              key={instance.bonus.id}
              className={`bonus ${instance.counted ? "active" : "uncounted"}`}
              title={
                instance.counted
                  ? instance.bonus.text
                  : instance.uncounted === "unique"
                    ? `${instance.bonus.text}\nNot counted: the piece is unique, and the build already has it`
                    : `${instance.bonus.text}\nNot counted: the build already has this bonus five times (the rule of five)`
              }
            >
              <span className="bonus-count">{label(instance)}</span>
              {bonusSummary(instance.bonus)}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

function Card({ hero, totals, power }: { hero: Hero; totals: Totals; power: Power }) {
  const stats = hero.archetype
    ? powerStats(hero.rules, hero.archetype, power, hero.slotsFor(power), globalBuffs(totals), hero.alphaBoosts)
    : [];
  return (
    <>
      <Header hero={hero} power={power} />
      {power.display_short_help && <div className="detail-help">{power.display_short_help}</div>}
      <StatTable
        groups={[stats.filter((stat) => stat.kind === "primary"), stats.filter((stat) => stat.kind === "secondary")]}
      />
      <SetBonuses hero={hero} power={power} />
    </>
  );
}

export default function PowerDetail({
  hero,
  totals,
  power,
}: {
  hero: Hero;
  totals: Totals;
  // The power under the pointer in the list, if any.
  power: Power | null;
}) {
  const column = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  // The card's top and its pointer's height in it, so the pointer meets the power's bar.
  const [place, setPlace] = useState<{ top: number; pointer: number } | null>(null);

  // The list in order, for the hovered power's neighbors.
  const order = [...hero.picks.filter((each) => each !== null), ...hero.inherents];
  const at = power ? order.indexOf(power) : -1;
  // The neighbors, nearest first.
  const above = at < 0 ? [] : order.slice(Math.max(0, at - REACH), at).reverse();
  const below = at < 0 ? [] : order.slice(at + 1, at + 1 + REACH);
  const neighbor = (each: Power, distance: number) => (
    <div
      className="detail-neighbor"
      key={each.full_name}
      style={
        {
          viewTransitionName: transitionName(each),
          "--zoom": ZOOM[distance] ?? ZOOM.at(-1),
          "--fade": FADE[distance] ?? FADE.at(-1),
        } as React.CSSProperties
      }
    >
      <Card hero={hero} totals={totals} power={each} />
    </div>
  );

  useLayoutEffect(() => {
    const bar = power && document.querySelector(`.powers [data-power="${CSS.escape(power.full_name)}"]`);
    if (!bar || !column.current || !card.current) {
      setPlace(null);
      return;
    }
    const area = column.current.getBoundingClientRect();
    const row = bar.getBoundingClientRect();
    const middle = row.top + row.height / 2 - area.top;
    const height = card.current.offsetHeight;
    // Centered on the bar, but kept within the column.
    const top = Math.max(0, Math.min(middle - height / 2, area.height - height));
    setPlace({ top, pointer: middle - top });
  }, [power, hero, totals]);

  return (
    <div className="power-detail-column" ref={column}>
      {power && (
        <div
          className="power-detail"
          style={{ top: place?.top ?? 0, visibility: place ? "visible" : "hidden" }}
          aria-live="polite"
        >
          <div className="detail-stack above">{above.map((each, i) => neighbor(each, i + 1)).reverse()}</div>
          <div className="detail-card" ref={card} style={{ viewTransitionName: transitionName(power) }}>
            <span className="detail-pointer" style={{ top: place?.pointer ?? 0 }} />
            <Card hero={hero} totals={totals} power={power} />
          </div>
          <div className="detail-stack below">{below.map((each, i) => neighbor(each, i + 1))}</div>
        </div>
      )}
    </div>
  );
}
