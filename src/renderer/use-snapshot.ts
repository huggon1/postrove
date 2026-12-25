import { useCallback, useEffect, useRef, type DependencyList } from "react";
import { bridge } from "./bridge";
import { coalesce } from "./refresh";

// Each subscription owns its queue. Changes of account, selection or view
// invalidate both its in-flight result and any trailing refresh.
export function useSnapshot(
  read: (signal: AbortSignal) => Promise<void>,
  deps: DependencyList,
) {
  const refresh = useRef<() => Promise<void>>(async () => {});
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const load = coalesce(async () => {
      if (!signal.aborted) await read(signal);
    });
    refresh.current = load;
    void load();
    const off = bridge.onChanged(() => void load());
    return () => {
      controller.abort();
      off();
    };
  }, deps);
  return useCallback(() => refresh.current(), []);
}
