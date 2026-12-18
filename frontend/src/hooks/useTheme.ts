import { useCallback, useEffect, useState } from "react";
import { readStorage, writeStorage } from "../lib/api";
import type { Theme } from "../types";

const THEME_KEY = "iop_theme";

export function useTheme() {
  const [theme, setTheme] = useState<Theme>(() =>
    readStorage(THEME_KEY) === "dark" ? "dark" : "light",
  );

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    writeStorage(THEME_KEY, theme);
  }, [theme]);

  const toggleTheme = useCallback(
    () => setTheme((t) => (t === "dark" ? "light" : "dark")),
    [],
  );

  return { theme, toggleTheme };
}
