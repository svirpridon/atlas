import { MouseEvent, SyntheticEvent, useEffect, useRef } from "react";

// A modal dialog opened as it mounts. Clicking the backdrop (the dialog element itself,
// outside its content) closes it, and closing calls onClose. Give the dialog onBackdrop as its
// onClick and onClosed as its onClose.
export function useModal(onClose?: () => void) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  const onBackdrop = (event: MouseEvent<HTMLDialogElement>) => {
    if (event.target === dialog.current) {
      dialog.current?.close();
    }
  };
  // React hands a dialog's close on to the dialogs it's inside (the help opened from the
  // enhancing window): only this dialog's own close is this dialog closing.
  const onClosed = (event: SyntheticEvent<HTMLDialogElement>) => {
    if (event.target === dialog.current) {
      onClose?.();
    }
  };
  return { dialog, onBackdrop, onClosed, close: () => dialog.current?.close() };
}
