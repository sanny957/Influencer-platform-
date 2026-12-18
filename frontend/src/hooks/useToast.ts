import { useCallback, useEffect, useRef, useState } from "react";
import type { ToastState, ToastTone } from "../types";

export function useToast(durationMs = 4000) {
  const [toast, setToast] = useState<ToastState | null>(null);
  const timerRef = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timerRef.current), []);

  const flash = useCallback(
    (message: string, tone: ToastTone = "info") => {
      window.clearTimeout(timerRef.current);
      setToast({ message, tone });
      timerRef.current = window.setTimeout(() => setToast(null), durationMs);
    },
    [durationMs],
  );

  return { toast, flash };
}
