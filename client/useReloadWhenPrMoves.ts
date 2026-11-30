import { useEffect, useRef } from "react";
import { prMoved, type PrHead } from "../shared/review";

/** Calls `reload` once for each change to the PR's head or title that `live` reports while `loaded` shows an older one. */
export function useReloadWhenPrMoves(live: PrHead | null | undefined, loaded: PrHead | null | undefined, reload: () => void): void {
  const seen = useRef<string | null>(null);
  const latest = useRef(reload);
  latest.current = reload;
  const liveSha = live?.headSha;
  const liveTitle = live?.title;
  const loadedSha = loaded?.headSha;
  const loadedTitle = loaded?.title;
  useEffect(() => {
    const live = liveSha === undefined || liveTitle === undefined ? null : { headSha: liveSha, title: liveTitle };
    const loaded = loadedSha === undefined || loadedTitle === undefined ? null : { headSha: loadedSha, title: loadedTitle };
    const next = prMoved(seen.current, live, loaded);
    seen.current = next.seen;
    if (next.reload) latest.current();
  }, [liveSha, liveTitle, loadedSha, loadedTitle]);
}
