import { MouseEvent } from "react";
import { Combobox } from "@base-ui/react/combobox";

import type { SetHero } from "../builder.tsx";
import { Hero, switchable } from "../models";
import { IncarnatePowerSet, Power, PowerType } from "../rules";
import { ComboPopup } from "./combo.tsx";
import { powerIcon } from "./paths.ts";

const ICON = 32;

function switchTitle(hero: Hero, power: Power): string {
  const name = power.display_name;
  if (power.type === PowerType.Click) {
    return hero.isOn(power)
      ? `${name}\nUsed: its buff is counted in the totals. Click to leave it out, right-click to empty the slot`
      : `${name}\nNot used: left out of the totals. Click to count it, right-click to empty the slot`;
  }
  return hero.isOn(power)
    ? `${name}\nOn: counted in the totals. Click to turn off, right-click to empty the slot`
    : `${name}\nOff. Click to turn on, right-click to empty the slot`;
}

// One incarnate slot: a socket showing the slot's initial until it's filled, then the power's
// icon. An empty slot (or one whose power doesn't change the totals, like Judgement) opens a
// menu of the slot's tier 4 powers. A filled one that does change them turns on and off like
// the powers in the list do. Right-click empties it.
function IncarnateSlot({ hero, setHero, slot }: { hero: Hero; setHero: SetHero; slot: IncarnatePowerSet }) {
  const chosen = hero.incarnates.get(slot) ?? null;
  const choose = (power: Power | null) => setHero({ incarnates: hero.withIncarnate(slot, power) });
  const empty = (event: MouseEvent) => {
    event.preventDefault();
    if (chosen) {
      choose(null);
    }
  };
  const icon = chosen && <img src={powerIcon(chosen)} width={ICON} height={ICON} alt="" />;

  if (chosen && switchable(chosen)) {
    const on = hero.isOn(chosen);
    return (
      <button
        className={`incarnate-socket power-switch ${chosen.type === PowerType.Toggle ? "toggle" : "click"} ${on ? "on" : "off"}`}
        title={switchTitle(hero, chosen)}
        aria-pressed={on}
        onClick={() => setHero({ toggled: hero.withToggled(chosen) })}
        onContextMenu={empty}
      >
        {icon}
      </button>
    );
  }

  return (
    <Combobox.Root
      items={slot._powers}
      value={chosen}
      onValueChange={(power: Power | null) => power && choose(power)}
      itemToStringLabel={(power: Power) => power.display_name}
    >
      <Combobox.Trigger
        className={`incarnate-socket ${chosen ? "filled" : "empty"}`}
        title={
          chosen
            ? `${chosen.display_name}\n${chosen.display_short_help}\nClick to change, right-click to empty the slot`
            : `${slot.display_name}: click to choose a power`
        }
        onContextMenu={empty}
      >
        {icon ?? slot.display_name[0]}
      </Combobox.Trigger>
      <ComboPopup empty="No powers match" className="pick-chooser">
        <Combobox.Input
          className="combo-input combo-filter"
          placeholder={`${slot.display_name} power...`}
          aria-label={`${slot.display_name} power`}
        />
        <Combobox.List className="combo-list">
          {(power: Power) => (
            <Combobox.Item key={power.full_name} value={power} className="combo-item" title={power.display_short_help}>
              <img src={powerIcon(power)} width={20} height={20} alt="" />
              {power.display_name}
            </Combobox.Item>
          )}
        </Combobox.List>
      </ComboPopup>
    </Combobox.Root>
  );
}

// The incarnate slots, below the powersets. Only tier 4 is offered: on Homecoming it's easy
// to get there, so the path up isn't worth planning.
export default function Incarnates({ hero, setHero }: { hero: Hero; setHero: SetHero }) {
  if (!hero.archetype) {
    return null;
  }
  return (
    <div className="overview-panel incarnates">
      <h3>Incarnates</h3>
      <div className="incarnate-slots">
        {hero.rules.incarnates.map((slot) => (
          <IncarnateSlot key={slot.name} hero={hero} setHero={setHero} slot={slot} />
        ))}
      </div>
    </div>
  );
}
