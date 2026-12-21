import { useCallback, useEffect, useMemo, useState } from "react";

function normalizePath(pathname: string): string {
  if (!pathname || pathname === "/") return "/";
  return pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
}

interface UsePathRouteOptions<T extends string> {
  routes: Record<T, string>;
  defaultValue: T;
  enabled?: boolean;
  initialOverride?: () => T | null;
}

/**
 * Syncs view/tab state with browser History (`pushState`/`popstate`) so Chrome's
 * Back and Forward buttons navigate within the SPA instead of exiting the site.
 */
export function usePathRoute<T extends string>({
  routes,
  defaultValue,
  enabled = true,
  initialOverride,
}: UsePathRouteOptions<T>): [
  T,
  (next: T, opts?: { replace?: boolean; force?: boolean }) => void,
] {
  const pathToValue = useMemo(() => {
    const map = new Map<string, T>();
    for (const [val, path] of Object.entries(routes) as Array<[T, string]>) {
      map.set(normalizePath(path), val);
    }
    return map;
  }, [routes]);

  const resolveFromLocation = useCallback((): T => {
    const override = initialOverride?.();
    if (override) return override;
    const matched = pathToValue.get(normalizePath(window.location.pathname));
    return matched ?? defaultValue;
  }, [defaultValue, initialOverride, pathToValue]);

  const [value, setValue] = useState<T>(resolveFromLocation);

  useEffect(() => {
    if (!enabled) return;
    const currentNorm = normalizePath(window.location.pathname);
    const matched = pathToValue.get(currentNorm);
    const nextVal = initialOverride?.() ?? matched ?? defaultValue;
    setValue(nextVal);
    if (!matched || normalizePath(routes[nextVal]) !== currentNorm) {
      const target = `${routes[nextVal]}${window.location.search}${window.location.hash}`;
      window.history.replaceState(null, "", target);
    }
  }, [defaultValue, enabled, initialOverride, pathToValue, routes]);

  useEffect(() => {
    if (!enabled) return;
    const onPopState = () => {
      const matched = pathToValue.get(normalizePath(window.location.pathname));
      if (matched) setValue(matched);
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [enabled, pathToValue]);

  const navigate = useCallback(
    (next: T, opts?: { replace?: boolean; force?: boolean }) => {
      setValue(next);
      if (!enabled && !opts?.force) return;
      const targetPath = normalizePath(routes[next]);
      const currentPath = normalizePath(window.location.pathname);
      if (targetPath === currentPath) return;
      const nextUrl = `${targetPath}${window.location.search}${window.location.hash}`;
      if (opts?.replace) {
        window.history.replaceState(null, "", nextUrl);
      } else {
        window.history.pushState(null, "", nextUrl);
      }
      window.scrollTo(0, 0);
    },
    [enabled, routes],
  );

  return [value, navigate];
}
