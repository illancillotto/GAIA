import { useEffect } from "react";
import type { Dispatch, SetStateAction } from "react";

import type { PresenzeCollaborator } from "@/types/api";

export const INITIAL_VISIBLE_ROWS = 36;
const VISIBLE_ROWS_STEP = 48;

export function useProgressiveRowExpansion(
  collaboratorRows: PresenzeCollaborator[],
  setVisibleRowCount: Dispatch<SetStateAction<number>>,
) {
  useEffect(() => {
    if (collaboratorRows.length <= INITIAL_VISIBLE_ROWS) return;

    let cancelled = false;
    let handle: number;
    const useIdleCallback = typeof window !== "undefined" && "requestIdleCallback" in window;

    const expandRows = () => {
      if (cancelled) return;
      setVisibleRowCount((current) => {
        if (current >= collaboratorRows.length) return current;
        const next = Math.min(current + VISIBLE_ROWS_STEP, collaboratorRows.length);
        if (next < collaboratorRows.length) {
          if (useIdleCallback) {
            handle = window.requestIdleCallback(expandRows, { timeout: 250 });
          } else {
            handle = window.setTimeout(expandRows, 80);
          }
        }
        return next;
      });
    };

    if (useIdleCallback) {
      handle = window.requestIdleCallback(expandRows, { timeout: 150 });
    } else {
      handle = window.setTimeout(expandRows, 80);
    }

    return () => {
      cancelled = true;
      if (useIdleCallback && "cancelIdleCallback" in window) {
        window.cancelIdleCallback(handle);
      } else {
        window.clearTimeout(handle);
      }
    };
  }, [collaboratorRows, setVisibleRowCount]);
}
