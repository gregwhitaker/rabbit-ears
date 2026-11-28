import {useEffect, useMemo, useRef, useState} from "react";
import type {Catalog} from "./catalog";
import {pagesUploadLimit, seedPagesYouTubeStations} from "./pagesYouTubeStations";
import {editLibraryCatalog, readLibrary} from "./storage";
import {fetchYouTubeGroup, YouTubeLineupUnavailable} from "./youtube";
import type {ImportProgress} from "./youtubePlaylist";
import {expiredLineups, reviseYouTubeStations, unavailableLineup, withYouTubeStations, youtubeLibraryId, youtubeRefreshMs} from "./youtubeCatalog";

const apiKey: string | undefined = import.meta.env.VITE_YOUTUBE_API_KEY?.trim();
const hourlyCheckMs = 60 * 60_000;
const starterRetryMs = 30_000;

export function useYouTubeStations(local: Catalog) {
  const [saved, setSaved] = useState<Catalog>();
  const localRef = useRef(local);
  localRef.current = local;
  const catalog = useMemo(() => withYouTubeStations(local, saved), [local, saved]);

  useEffect(() => {
    const controller = new AbortController();
    const {signal} = controller;
    let refreshing = false;
    const nextCheck = new Map<string, number>();
    let retryTimer: ReturnType<typeof setTimeout>;
    let sessionDefaults: Catalog | undefined;
    async function editCache(edit: (current?: Catalog) => Catalog) {
      if (!sessionDefaults) return editLibraryCatalog(youtubeLibraryId, edit);
      sessionDefaults = edit(sessionDefaults);
      return sessionDefaults;
    }
    async function refresh() {
      if (refreshing || document.hidden) return;
      refreshing = true;
      const checkedAt = Date.now();
      let retryStarters = false;
      try {
        let cache = (await readLibrary(youtubeLibraryId))?.catalog;
        if (cache) sessionDefaults = undefined;
        cache ??= sessionDefaults;
        if (import.meta.env.MODE === "pages") {
          const seed = (current?: Catalog) => seedPagesYouTubeStations(current, localRef.current);
          const seeded = seed(cache);
          if (seeded !== cache) {
            // Recheck the saved numbers in the transaction in case another tab just edited the dial.
            cache = await editLibraryCatalog(youtubeLibraryId, seed).catch(() => {
              sessionDefaults = seeded;
              return seeded;
            });
          }
        }
        if (cache && expiredLineups(cache).length) {
          // Discard expired YouTube metadata even when offline, while preserving
          // each subscription's URL and dial number for the next refresh.
          cache = await editCache(current => {
            signal.throwIfAborted();
            if (!current) throw new Error("Library removed.");
            return expiredLineups(current).reduce((result, st) =>
              reviseYouTubeStations(result, localRef.current, st.id, unavailableLineup(st, 0)), current);
          });
        }
        if (signal.aborted) return;
        setSaved(cache);
        for (const station of cache?.stations ?? []) {
          const source = station.youtube;
          const next = nextCheck.get(station.id);
          if (!source || (next !== undefined && checkedAt < next)) continue;
          const pagesDefault = pagesUploadLimit(station.id.slice("youtube/".length));
          if (!pagesDefault && checkedAt - source.refreshedAt < youtubeRefreshMs) continue;
          nextCheck.set(station.id, checkedAt + hourlyCheckMs);
          try {
            const group = await fetchYouTubeGroup(source.url, apiKey, signal, cache?.media).catch(error => {
              if (error instanceof YouTubeLineupUnavailable && !source.starter) return unavailableLineup(station, Date.now());
              throw error;
            });
            const updated = await editCache(current => {
              signal.throwIfAborted();
              if (!current) throw new Error("Station removed.");
              const latest = current.stations.find(st => st.id === station.id);
              if (latest?.youtube?.refreshedAt !== source.refreshedAt) return current;
              return reviseYouTubeStations(current, localRef.current, station.id, group);
            });
            if (!signal.aborted) setSaved(updated);
          } catch {
            if (signal.aborted) return;
            if (source.starter && next === undefined) {
              nextCheck.set(station.id, checkedAt + starterRetryMs);
              retryStarters = true;
            }
          }
        }
      } catch { /* Storage may be unavailable during shutdown. */ }
      finally {
        refreshing = false;
        if (retryStarters && !signal.aborted) {
          clearTimeout(retryTimer);
          retryTimer = setTimeout(refresh, starterRetryMs);
        }
      }
    }
    void refresh();
    const timer = setInterval(() => void refresh(), hourlyCheckMs);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      controller.abort();
      clearInterval(timer);
      clearTimeout(retryTimer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  async function add(input: string, signal: AbortSignal, progress?: ImportProgress) {
    const group = await fetchYouTubeGroup(input, apiKey, signal, saved?.media, progress);
    const updated = await editLibraryCatalog(youtubeLibraryId, current => {
      signal.throwIfAborted();
      return reviseYouTubeStations(current, localRef.current, group.id, group);
    });
    setSaved(updated);
    return updated.stations.find(st => st.id === group.id)!;
  }

  async function remove(id: string) {
    const updated = await editLibraryCatalog(youtubeLibraryId, current => reviseYouTubeStations(current, localRef.current, id));
    setSaved(updated);
  }

  return {catalog, add, remove};
}
