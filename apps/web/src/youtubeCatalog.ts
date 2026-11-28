import {buildCatalog, type Catalog, type Station, type StationGroup} from "./catalog";
import type {YouTubeGroup} from "./youtube";

export const youtubeLibraryId = "youtube";
export const youtubeRefreshMs = 24 * 60 * 60 * 1000;

// Local libraries keep their own numbering. Leave space for the same saved YouTube
// stations when switching folders or when a folder grows past an occupied number.
export function withYouTubeStations(local: Catalog, youtube?: Catalog): Catalog {
  if (!youtube) return local;
  const reserved = Object.values(youtube.numbers).sort((a, b) => a - b);
  const numbers = {...youtube.numbers};
  for (const [id, original] of Object.entries(local.numbers)) {
    let number = original;
    for (const slot of reserved) {
      if (slot > number) break;
      number++;
    }
    numbers[id] = number;
  }
  const localStations = local.stations.map(station => station.number === numbers[station.id]
    ? station : {...station, number: numbers[station.id]});
  return {...local, numbers, media: {...local.media, ...youtube.media},
    stations: [...localStations, ...youtube.stations].sort((a, b) => a.number - b.number)};
}

export function reviseYouTubeStations(previous: Catalog | undefined, local: Catalog, id: string, group?: YouTubeGroup): Catalog {
  const catalog = previous ?? buildCatalog(youtubeLibraryId, "YouTube", [], []);
  const old = catalog.stations.find(st => st.id === id);
  const groups: StationGroup[] = catalog.stations.filter(st => st.id !== id).map(st => ({
    id: st.id, name: st.name, youtube: st.youtube, programs: st.programIds.map(key => catalog.media[key])
  }));
  const numbers = {...catalog.numbers};
  if (group) {
    if (numbers[id] === undefined) {
      const dial = withYouTubeStations(local, previous);
      numbers[id] = Object.values(dial.numbers).reduce((largest, n) => Math.max(largest, n), 1) + 1;
    }
    groups.push(old?.youtube?.starter !== undefined ? {...group, youtube: {...group.youtube, starter: false}} : group);
  }
  // A starter reel or status card gives way as soon as the actual uploads arrive.
  const stations = old?.youtube?.starter || old?.youtube?.unavailable || group?.youtube.unavailable
    ? catalog.stations.filter(st => st.id !== id) : catalog.stations;
  return buildCatalog(youtubeLibraryId, "YouTube", groups, [], {...catalog, numbers, stations});
}

export function unavailableLineup(station: Station, refreshedAt: number): YouTubeGroup {
  return {id: station.id, name: "YouTube station " + station.number,
    youtube: {url: station.youtube!.url, refreshedAt, unavailable: true},
    programs: [{id: station.id + "/unavailable", title: "Lineup unavailable", durationMs: youtubeRefreshMs}]};
}

export function expiredLineups(catalog: Catalog) {
  return catalog.stations.filter(st => st.youtube && !st.youtube.starter && !st.youtube.unavailable &&
    Date.now() - st.youtube.refreshedAt >= 30 * youtubeRefreshMs);
}
