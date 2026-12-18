import { MouseEvent, ReactNode, useState } from "react";

import { ruleset } from "../data";
import { dataDate } from "./labels.ts";
import { useModal } from "./modal.ts";

// Help: the quickstart guide (on a new build's page, and from the ? beside the menu), and how
// enhancing works (from the ? in the enhancement window). Only what differs from the game
// itself: everything else works the way City of Heroes does.

export function QuickstartGuide() {
  return (
    <ol className="quickstart">
      <li>
        The URL is the build.{" "}
        <a href="https://www.youtube.com/watch?v=woKUEIJkwxI" target="_blank" rel="noreferrer">
          No logins. No Trackers. No cookie banners to ignore.
        </a>
        <ol>
          <li>
            To send the build to someone, send them the link. They get a copy, without the history of how you got there.
          </li>
          <li>
            <strong>
              <u>To keep your build, bookmark the page.</u>
            </strong>
          </li>
          <li>To undo or redo, use the browser&apos;s back and forward arrows.</li>
        </ol>
      </li>
      <li>Most interactions should be obvious: they&apos;re modeled on City of Heroes.</li>
      <li>
        This builder is designed for Homecoming, level 50, and incarnate powers. Its powers and enhancements are the
        game&apos;s as of {dataDate(ruleset.revision)}.
      </li>
      <li>
        Adding slots to a power isn&apos;t a thing here. Just add enhancements. The builder knows that what you filled
        with enhancements is used, and what you didn&apos;t fill isn&apos;t empty slots.
      </li>
      <li>
        Shortcuts for slotting:
        <ol>
          <li>
            With the pointer over a power, Ctrl-C copies its enhancements and Ctrl-V pastes them into another power, as
            far as that power takes them. Ctrl-X cuts: the pieces leave the first power when they&apos;re pasted.
          </li>
          <li>
            Shift-click powers to select them (or click &ldquo;+ Consider other enhancements&rdquo; in a power&apos;s
            enhancements), then compare: slottings of one power (&ldquo;Pick what to slot&rdquo;), or one slotting tried
            in several powers (&ldquo;Pick where to slot&rdquo;).
          </li>
        </ol>
      </li>
      <li>
        The builder will let you do &ldquo;illegal&rdquo; things.
        <ol>
          <li>You can slot two of a unique enhancement. The second gets a red error circle.</li>
          <li>You can slot 100 enhancement slots. The last 33 get red error circles.</li>
          <li>This is on purpose, so you can develop and explore a build while seeing that it&apos;s invalid.</li>
        </ol>
      </li>
    </ol>
  );
}

export function EnhancingGuide() {
  return (
    <ul className="quickstart">
      <li>The power&apos;s card shows what it has and does; the enhancements below change it in the build.</li>
      <li>Click a set piece to slot it; click it again to take it out.</li>
      <li>
        Click a standard IO or special enhancement to slot one more; right-click it, or click &times; on its slot, to
        take one out.
      </li>
      <li>
        In the card&apos;s six slots, click a piece to boost it (+5, or +3 for Hamidon-style specials), and again to
        unboost it. Click its &times; to take it out (or right-click: that unboosts a boosted piece, and takes out an
        unboosted one).
      </li>
      <li>
        Click a quickslot suggestion (along the top) to replace the power&apos;s slotting with it; &ldquo;Clear&rdquo;
        takes everything out.
      </li>
      <li>Hover over a set to see its bonuses; sort the sets by the bonus you&apos;re after.</li>
      <li>
        Slotting past what the game allows (too many slots, a unique piece twice) is allowed, and marked with a red
        circle: hover over it to see why.
      </li>
    </ul>
  );
}

export function CompareGuide() {
  return (
    <ul className="quickstart">
      <li>
        Each column is the build with that slotting. Comparing slottings of one power, the left column is what it has
        now, and each other column&apos;s numbers are green where they beat it and red where they don&apos;t. Comparing
        powers, &ldquo;Now&rdquo; is the build as it is. &ldquo;Build vs now&rdquo; is what the column changes in the
        whole build, set bonuses included.
      </li>
      <li>
        The enhancements below edit the column marked &ldquo;Editing&rdquo;. Click another column&apos;s title to edit
        it instead.
      </li>
      <li>
        With &ldquo;Copy changes&rdquo; on, each change is made in the other columns too, where the power takes the
        piece and has room. A melee ATO goes in any attack that takes the set; a basic IO in any power that takes what
        it enhances.
      </li>
      <li>
        &ldquo;+ Consider other enhancements&rdquo; adds a copy of the power&apos;s slotting to change beside the
        current one, as many as fit the window (at least two); &times; on a column takes it away.
      </li>
      <li>
        While comparing, nothing in the build changes until you click &ldquo;Use this&rdquo; on a column. For one power,
        that goes back to its own card, now with that slotting.
      </li>
    </ul>
  );
}

// A modal dialog with a title and a close button; clicking the backdrop closes it too.
export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const { dialog, onBackdrop, onClosed, close } = useModal(onClose);
  // Clicks inside this dialog shouldn't reach a dialog it's opened from.
  const onClick = (event: MouseEvent<HTMLDialogElement>) => {
    event.stopPropagation();
    onBackdrop(event);
  };
  return (
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
    <dialog className="settings help" ref={dialog} onClose={onClosed} onClick={onClick} aria-label={title}>
      <header className="settings-header">
        <h2>{title}</h2>
        <button className="picker-close" title="Close" onClick={close}>
          ×
        </button>
      </header>
      {children}
    </dialog>
  );
}

// A round ? button that opens a help dialog.
export function HelpButton({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        className={`help-button ${className ?? ""}`}
        title={title}
        aria-label={title}
        onClick={() => setOpen(true)}
      >
        ?
      </button>
      {open && (
        <Modal title={title} onClose={() => setOpen(false)}>
          {children}
        </Modal>
      )}
    </>
  );
}

// A new build's page: the quickstart guide, across the whole width, and the way in.
export default function GettingStarted({ onOpen }: { onOpen: () => void }) {
  return (
    <div className="getting-started overview-panel">
      <h2>Quickstart guide</h2>
      <QuickstartGuide />
      <button className="settings-choice selected getting-started-go" onClick={onOpen}>
        Choose an archetype
      </button>
      <p className="credits">City of Heroes graphics and icons © Cryptic Studios / NCsoft.</p>
      <p className="credits">
        Red Circle font from the City of Heroes fansite kit, © Cryptic Studios or{" "}
        <a href="https://web.archive.org/web/20070420191147/http://www.haroldsfonts.com/redcircle.html">
          Harold Lohner
        </a>
        .
      </p>
      <p className="credits">
        Quickslots: thanks to icesphere on the Homecoming forums for allowing datamining of his build archive.
      </p>
    </div>
  );
}
