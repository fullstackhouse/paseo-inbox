import { useCallback, useRef } from "react";

/** `fn` under one identity for the component's life; a call always runs the latest render's `fn`. */
export function useStable<Fn extends (...args: never[]) => unknown>(fn: Fn): Fn {
  const latest = useRef(fn);
  latest.current = fn;
  return useCallback(((...args) => latest.current(...args)) as Fn, []);
}
