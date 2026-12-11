import { ReactNode } from "react";
import { Combobox } from "@base-ui/react/combobox";

// The popup every menu (Base UI comboboxes) uses: a dark, blue-framed panel under its
// field, which flips above it when there isn't room below.
export function ComboPopup({ children, empty, className }: { children: ReactNode; empty: string; className?: string }) {
  return (
    <Combobox.Portal>
      <Combobox.Positioner className="combo-positioner" align="start" sideOffset={2}>
        <Combobox.Popup className={`combo-popup ${className ?? ""}`}>
          {children}
          <Combobox.Empty>
            <div className="combo-empty">{empty}</div>
          </Combobox.Empty>
        </Combobox.Popup>
      </Combobox.Positioner>
    </Combobox.Portal>
  );
}

// A caret for opening a menu from its field.
export function ComboTrigger({ label }: { label: string }) {
  return (
    <Combobox.Trigger className="combo-trigger" aria-label={label}>
      <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
        <path d="M12 6H4l4 4.5z" />
      </svg>
    </Combobox.Trigger>
  );
}
