import { useEffect } from "react";

// closes a popover on Escape or a press anywhere outside the elements that
// match `keep` (the popover itself and the button that opens it)
export function useDismiss(open: boolean, close: () => void, keep: string) {
  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") close();
    }
    function onDown(event: PointerEvent) {
      const target = event.target as HTMLElement | null;
      if (!target?.closest(keep)) close();
    }
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onDown);
    };
  }, [open, close, keep]);
}
