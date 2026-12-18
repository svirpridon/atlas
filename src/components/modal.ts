import { MouseEvent, useEffect, useRef } from "react";

// A modal dialog opened as it mounts. Clicking the backdrop (the dialog element itself,
// outside its content) closes it, and closing calls the dialog's onClose.
export function useModal() {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  const onBackdrop = (event: MouseEvent<HTMLDialogElement>) => {
    if (event.target === dialog.current) {
      dialog.current?.close();
    }
  };
  return { dialog, onBackdrop, close: () => dialog.current?.close() };
}
