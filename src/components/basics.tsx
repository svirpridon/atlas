import { Combobox } from "@base-ui/react/combobox";

import type { SetHero } from "../builder.tsx";
import { Hero } from "../models";
import { Archetype, PowerSet } from "../rules";
import { ComboPopup, ComboTrigger } from "./combo.tsx";
import { withProblems } from "./problems.ts";
import { SetIcon, setColor } from "./powersets.tsx";

function ArchetypeIcon({ archetype }: { archetype: Archetype }) {
  return <img src={`/atlas/archetype/${archetype.icon}`} width={24} height={24} alt={""} />;
}

// Categories have colors of their own (the menu's headings, the bar on each tag); each
// powerset is drawn with its iconic power's icon and color (see powersets.tsx).
const categoryOrder = ["Primary", "Secondary", "Epic", "Pool"];

function PowersetTag({ set, problems }: { set: PowerSet; problems?: Array<string> }) {
  return (
    <span
      className={`powerset-tag ${set.category.toLowerCase()} ${problems ? "invalid" : ""}`}
      style={{ background: setColor(set) }}
      title={problems ? withProblems(set.display_name, problems) : undefined}
    >
      <SetIcon set={set} />
      {set.display_name}
    </span>
  );
}

function powersetPrompt(hero: Hero): string {
  if (!hero.archetype) {
    return "Choose an archetype first";
  }
  return hero.primary && hero.secondary ? "Add epic or pool powersets..." : "Choose primary and secondary powersets...";
}

// Grouped by category, sorted by name. Until a primary and a secondary are picked, offer
// only those; epics and pools come after.
function offeredPowerSets(hero: Hero): Array<{ category: string; items: Array<PowerSet> }> {
  const ready = hero.primary && hero.secondary;
  return categoryOrder
    .filter((category) => ready || category === "Primary" || category === "Secondary")
    .map((category) => ({
      category,
      items: hero.availablePowerSets
        .filter((set) => set.category === category)
        .sort((a, b) => a.display_name.localeCompare(b.display_name)),
    }))
    .filter((group) => group.items.length > 0);
}

function ArchetypePicker({ hero, setHero }: BasicsType) {
  return (
    <Combobox.Root
      items={hero.availableArchetypes}
      value={hero.archetype}
      onValueChange={(value: Archetype | null) => value && setHero({ archetype: value.name })}
      itemToStringLabel={(archetype: Archetype) => archetype.display_name}
    >
      <Combobox.InputGroup className="combo archetype-picker">
        {hero.archetype && <ArchetypeIcon archetype={hero.archetype} />}
        <Combobox.Input className="combo-input archetype" placeholder="Archetype" aria-label="Archetype" />
        <ComboTrigger label="Choose an archetype" />
      </Combobox.InputGroup>
      <ComboPopup empty="No archetypes match">
        <Combobox.List className="combo-list">
          {(archetype: Archetype) => (
            <Combobox.Item key={archetype.name} value={archetype} className="combo-item archetype">
              <ArchetypeIcon archetype={archetype} />
              {archetype.display_name}
            </Combobox.Item>
          )}
        </Combobox.List>
      </ComboPopup>
    </Combobox.Root>
  );
}

// Picked powersets show as tags; the menu stays open to pick several, and picking a set
// again takes it off (as does backspace).
function PowersetPicker({ hero, setHero }: BasicsType) {
  return (
    <Combobox.Root
      multiple
      items={offeredPowerSets(hero)}
      value={hero.powersets}
      disabled={!hero.archetype}
      onValueChange={(value: Array<PowerSet>) => setHero({ powersets: value.map((set) => set.name) })}
      onOpenChange={(open, details) => {
        if (!open && details.reason === "item-press") details.cancel();
      }}
      itemToStringLabel={(set: PowerSet) => set.display_name}
    >
      <Combobox.InputGroup className="combo powerset-picker">
        <Combobox.Chips className="combo-chips">
          {hero.powersets.map((set) => (
            <Combobox.Chip key={set.name} className="combo-chip" aria-label={set.display_name}>
              <PowersetTag set={set} problems={hero.validation.powersets.get(set)} />
            </Combobox.Chip>
          ))}
          <Combobox.Input className="combo-input" placeholder={powersetPrompt(hero)} aria-label="Powersets" />
        </Combobox.Chips>
      </Combobox.InputGroup>
      <ComboPopup empty="No powersets match">
        <Combobox.List className="combo-list">
          {(group: { category: string; items: Array<PowerSet> }) => (
            <Combobox.Group key={group.category} items={group.items}>
              <Combobox.GroupLabel className={`combo-group-label powerset-group ${group.category.toLowerCase()}`}>
                {group.category} Powersets
              </Combobox.GroupLabel>
              <Combobox.Collection>
                {(set: PowerSet) => (
                  <Combobox.Item key={set.name} value={set} className="combo-item powerset-item">
                    <SetIcon set={set} />
                    {set.display_name}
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

interface BasicsType {
  hero: Hero;
  setHero: SetHero;
}

export default function Basics({ hero, setHero }: BasicsType) {
  return (
    <div className="basics">
      <div className="basics-row">
        <input
          className="hero-name"
          onChange={(e) => setHero({ name: e.target.value })}
          maxLength={20}
          placeholder="Name"
          value={hero.name}
        />
        <ArchetypePicker hero={hero} setHero={setHero} />
      </div>
      <PowersetPicker hero={hero} setHero={setHero} />
    </div>
  );
}
