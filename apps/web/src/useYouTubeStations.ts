import {useEffect, useMemo, useRef, useState} from "react";
import type {Catalog} from "./catalog";
import {editLibraryCatalog, preference, readLibrary, savePreference} from "./storage";
import {fetchYouTubeGroup, YouTubeLineupUnavailable} from "./youtube";
import {expiredLineups, reviseYouTubeStations, unavailableLineup, withYouTubeStations, youtubeLibraryId, youtubeRefreshMs} from "./youtubeCatalog";

const apiKey: string | undefined = import.meta.env.VITE_YOUTUBE_API_KEY?.trim();
const localSetup = !apiKey && ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
const localKeyPreference = "youtube-api-key";
const readKey = () => apiKey || (localSetup ? preference(localKeyPreference) ?? undefined : undefined);

export function useYouTubeStations(local: Catalog) {
  const [saved, setSaved] = useState<Catalog>();
  const localRef = useRef(local);
  localRef.current = local;
  const catalog = useMemo(() => withYouTubeStations(local, saved), [local, saved]);

  useEffect(() => {
    const controller = new AbortController();
    const {signal} = controller;
    let refreshing = false;
    const retryAfter = new Map<string, number>();
    async function refresh() {
      if (refreshing || document.hidden) return;
      refreshing = true;
      try {
        let cache = (await readLibrary(youtubeLibraryId))?.catalog;
        if (cache && expiredLineups(cache).length) {
          // Discard expired YouTube metadata even when offline, while preserving
          // each subscription's URL and dial number for the next refresh.
          cache = await editLibraryCatalog(youtubeLibraryId, current => {
            signal.throwIfAborted();
            if (!current) throw new Error("Library removed.");
            return expiredLineups(current).reduce((result, st) =>
              reviseYouTubeStations(result, localRef.current, st.id, unavailableLineup(st, 0)), current);
          });
        }
        if (signal.aborted) return;
        setSaved(cache);
        const key = readKey();
        for (const station of cache?.stations ?? []) {
          const source = station.youtube;
          if (!key || !source || Date.now() - source.refreshedAt < youtubeRefreshMs || Date.now() < (retryAfter.get(station.id) ?? 0)) continue;
          retryAfter.set(station.id, Date.now() + 60 * 60_000);
          try {
            const group = await fetchYouTubeGroup(source.url, key, signal).catch(error => {
              if (error instanceof YouTubeLineupUnavailable) return unavailableLineup(station, Date.now());
              throw error;
            });
            const updated = await editLibraryCatalog(youtubeLibraryId, current => {
              signal.throwIfAborted();
              if (!current) throw new Error("Station removed.");
              const latest = current.stations.find(st => st.id === station.id);
              if (latest?.youtube?.refreshedAt !== source.refreshedAt) return current;
              return reviseYouTubeStations(current, localRef.current, station.id, group);
            });
            if (!signal.aborted) setSaved(updated);
          } catch { if (signal.aborted) return; } // Retry later using the saved lineup.
        }
      } catch { /* Storage may be unavailable during shutdown. */ }
      finally { refreshing = false; }
    }
    void refresh();
    const timer = setInterval(() => void refresh(), 60 * 60_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      controller.abort();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  async function add(input: string, signal: AbortSignal, localKey?: string) {
    const key = (localSetup && localKey?.trim()) || readKey();
    const group = await fetchYouTubeGroup(input, key, signal);
    const updated = await editLibraryCatalog(youtubeLibraryId, current => {
      signal.throwIfAborted();
      return reviseYouTubeStations(current, localRef.current, group.id, group);
    });
    if (localSetup && key) savePreference(localKeyPreference, key);
    setSaved(updated);
    return updated.stations.find(st => st.id === group.id)!;
  }

  async function remove(id: string) {
    const updated = await editLibraryCatalog(youtubeLibraryId, current => reviseYouTubeStations(current, localRef.current, id));
    setSaved(updated);
  }

  return {catalog, add, remove, localKey: localSetup ? preference(localKeyPreference) ?? "" : undefined};
}
