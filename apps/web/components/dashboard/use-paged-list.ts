"use client";

import { useCallback, useEffect, useState } from "react";
import type { PageResult } from "@/lib/catalog";

/**
 * One page of a list from the API. `load` must be memoized: a new function
 * means new filters and fetches again. Null means not ready to load yet.
 */
export function usePagedList<T>(
  load: ((page: number) => Promise<PageResult<T>>) | null,
  page: number,
  errorMessage: string,
) {
  const [result, setResult] = useState<PageResult<T> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  // reloadKey re-runs this after a row is changed.
  // biome-ignore lint/correctness/useExhaustiveDependencies: reloadKey only re-runs the effect.
  useEffect(() => {
    if (!load) {
      return;
    }
    let active = true;
    setLoading(true);
    load(page)
      .then((next) => {
        if (active) {
          setResult(next);
          setError(null);
        }
      })
      .catch(() => {
        if (active) {
          setError(errorMessage);
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [load, page, errorMessage, reloadKey]);

  const reload = useCallback(() => setReloadKey((key) => key + 1), []);

  return { result, loading, error, reload };
}

/** `value`, once it has stopped changing for a moment. */
export function useDebounced(value: string, delayMs = 300): string {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}
