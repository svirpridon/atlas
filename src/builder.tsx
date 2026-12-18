import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { buildHash, decodeBuild } from "./avro";
import { AvroHero, Hero } from "./models";
import { ruleset } from "./data";

import BuildSummary, { SettingsDialog, View } from "./components/settings.tsx";
import Incarnates from "./components/incarnates.tsx";
import Powers from "./components/powers.tsx";
import Overview from "./components/overview.tsx";
import GettingStarted from "./components/help.tsx";
import PowerDetail, { useHoveredPower } from "./components/detail.tsx";
import { ClickMode, DEFAULT_FURY, DEFAULT_TARGET, Target, computeTotals } from "./models/totals.ts";
import { archetypeIcon, asset } from "./components/paths.ts";

// Going to want context to pass state without all the silly props stuff
// * https://react.dev/learn/passing-data-deeply-with-context
//
// City of Heroes validation rules
// * https://homecoming.wiki/wiki/Leveling_Chart
// * https://homecoming.wiki/wiki/Enhancements
// * https://homecoming.wiki/wiki/Enhancement_Diversification

const EMPTY_BUILD: AvroHero = { name: "", archetype: null, powersets: [], powers: [], slots: [] };

// How the components change the build: the fields given replace the hero's, and the result
// goes in the URL.
export type SetHero = (updates: Partial<AvroHero>) => void;

export default function Builder() {
  const [hash, setHash] = useState<string>(window.location.hash);
  useEffect(() => {
    const onHashChange = () => setHash(window.location.hash);
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  // A link that doesn't decode (mistyped, cut short by a chat app, or made by a version of
  // the builder that stored builds differently) opens a new build, and says so.
  const decoded = useMemo(() => (hash.length > 1 ? decodeBuild(hash.substring(1)) : null), [hash]);
  const unreadable = hash.length > 1 && !decoded;
  const hero: Hero = useMemo(() => new Hero(ruleset, decoded || EMPTY_BUILD), [decoded]);

  const setHero: SetHero = (updates) => {
    window.location.href = buildHash({ ...hero.serialize(), ...updates });
  };

  useEffect(() => {
    // A fresh page, with neither a name nor an archetype yet, invites making one.
    document.title = hero.name || hero.archetype ? hero.description : "Atlas: Create New Hero";
  }, [hero]);

  // The tab's icon is the build's archetype, or the game's hero star before there is one.
  const favicon = hero.archetype ? archetypeIcon(hero.archetype) : asset("ui/hero-star.png");
  // A new link each time: some browsers don't notice an icon link's href changing.
  useEffect(() => {
    const link = document.createElement("link");
    link.rel = "icon";
    link.type = "image/png";
    link.href = favicon;
    document.querySelectorAll("link[rel='icon']").forEach((old) => old.remove());
    document.head.appendChild(link);
  }, [favicon]);

  // How click buffs count, how much Fury a Brute has and which foes attacks are rated
  // against are ways of looking at the build, not part of it: not saved.
  const [mode, setMode] = useState<ClickMode>("perma");
  const [fury, setFury] = useState(DEFAULT_FURY);
  const [target, setTarget] = useState<Target>(DEFAULT_TARGET);
  const totalsFor = useCallback((other: Hero) => computeTotals(other, mode, fury, target), [mode, fury, target]);
  const totals = useMemo(() => totalsFor(hero), [hero, totalsFor]);
  const view: View = { mode, setMode, fury, setFury, target, setTarget };
  const [settingsOpen, setSettingsOpen] = useState(false);
  // The power under the pointer, for its details beside the list.
  const [hovered, setHovered] = useHoveredPower();

  // Wide windows: the character's setup and numbers in a sidebar, the powers beside it, and
  // hover details in the space left over. Narrow ones stack them (see index.css).
  return (
    <div className="builder-layout">
      {unreadable && <UnreadableLink />}
      {settingsOpen && (
        <SettingsDialog
          hero={hero}
          setHero={setHero}
          totals={totals}
          view={view}
          onClose={() => setSettingsOpen(false)}
        />
      )}
      {hero.archetype ? (
        <>
          <div className="builder-sidebar">
            <BuildSummary hero={hero} onOpen={() => setSettingsOpen(true)} />
            <Incarnates hero={hero} setHero={setHero} />
            <Overview hero={hero} totals={totals} />
          </div>
          <Powers
            hero={hero}
            setHero={setHero}
            totals={totals}
            totalsFor={totalsFor}
            hovered={hovered}
            onHover={setHovered}
          />
          <PowerDetail hero={hero} totals={totals} power={hovered} />
        </>
      ) : (
        // A new build: the quickstart guide, and the way in.
        <GettingStarted onOpen={() => setSettingsOpen(true)} />
      )}
    </div>
  );
}

// Shown over the builder when the link's build can't be read. The link stays in the address
// bar (and the history) so it isn't lost; the button opens the builder without it.
function UnreadableLink() {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog className="notice" ref={dialog}>
      <h2>This build link can&apos;t be read</h2>
      <p>
        It may have been cut short when it was copied, or made by a version of the builder that saved builds
        differently. The link is still in the address bar if you want to keep it.
      </p>
      <a className="notice-button" href={window.location.pathname}>
        Start a new build
      </a>
    </dialog>
  );
}
