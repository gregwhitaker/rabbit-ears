import {
  breakIntervals, compileSchedule, retimeBreaks, reviseTimeline, stableHash,
  type BreakInterval, type BreakMode, type Commercial, type Decade, type Program, type Timeline
} from "@rabbit-ears/schedule";
import {commercials} from "./commercials";
import {demoPrograms} from "./demoPrograms";

export interface Media extends Program {
  title: string;
  youtubeId?: string;
  youtubeCheckedAt?: number;
  url?: string;
  poster?: string;
  path?: string;
  decade?: Decade;
  credit?: string;
  sourceUrl?: string;
  license?: string;
  licenseUrl?: string;
  edits?: string;
}

export interface Station {
  id: string;
  number: number;
  name: string;
  programIds: string[];
  mode: BreakMode;
  breakInterval: BreakInterval;
  timeline: Timeline;
  youtube?: {url: string; refreshedAt: number; unavailable?: boolean; starter?: boolean};
}

export type BreakSettings = Pick<Station, "mode" | "breakInterval">;
export type Channel = Pick<Station, "id" | "number" | "name">;
export const guideChannel: Channel = {id: "guide", number: 1, name: "TV Guide"};

export interface AllChannelInterval {
  id: string;
  interval: BreakInterval;
  appliedAtMs: number;
}

export interface Catalog {
  id: string;
  name: string;
  stations: Station[];
  media: Record<string, Media>;
  adIds: string[];
  numbers: Record<string, number>;
  issues: string[];
  allChannelInterval?: AllChannelInterval;
}

export type StationGroup = {id: string; name: string; programs: Media[]; youtube?: Station["youtube"]};

export const standardSpots: Media[] = commercials.map(spot => ({...spot, id: "spot/" + spot.id}));
export const stationNumber = (n: number) => String(n).padStart(2, "0");

function scheduleFor(key: string, programs: Media[], ads: Media[], mode: BreakMode, interval: BreakInterval) {
  const spots = ads.filter((ad): ad is Media & Commercial => ad.decade !== undefined);
  return compileSchedule(key, programs, spots, mode, undefined, interval);
}

export function buildCatalog(id: string, name: string, groups: StationGroup[], ads: Media[],
  previous?: Catalog, issues: string[] = [], demoStart?: number, allChannelInterval = previous?.allChannelInterval): Catalog {
  const now = Date.now();
  if (previous) previous = applyAllChannelInterval(previous, allChannelInterval);
  const media: Record<string, Media> = Object.fromEntries(ads.map(ad => [ad.id, ad]));
  const numbers = {...previous?.numbers};
  let largest = Object.values(numbers).reduce((max, n) => Math.max(max, n), 1);
  const stations = groups.filter(g => g.programs.length).map((group, i) => {
    const old = previous?.stations.find(st => st.id === group.id);
    for (const program of group.programs) media[program.id] = program;
    const mode = group.youtube ? "off" : old?.mode ?? "mixed";
    const breakInterval = breakIntervals.find(value => value === old?.breakInterval) ?? allChannelInterval?.interval ?? "auto";
    const proposed = scheduleFor(id + "/" + group.id, group.programs, ads, mode, breakInterval);
    const fraction = demoStart === undefined ? 0.12 + (stableHash(group.id) % 54) / 100 : 0.12 + (i % 3) * 0.1;
    const epochMs = (demoStart ?? now) - Math.floor(proposed.segments[0].durationMs * fraction);
    const timeline = reviseTimeline(old?.timeline, {...proposed, epochMs}, now);
    // The old version stays on air until the next program. Keep its display metadata.
    for (const segment of timeline.current.segments) {
      const oldMedia = previous?.media[segment.mediaId];
      if (!media[segment.mediaId] && oldMedia) media[segment.mediaId] = oldMedia;
    }
    numbers[group.id] ??= ++largest;
    return {id: group.id, name: group.name, number: numbers[group.id], mode, breakInterval, timeline, youtube: group.youtube,
      programIds: group.programs.map(p => p.id)};
  }).sort((a, b) => a.number - b.number);
  return {id, name, media, stations, numbers, adIds: ads.map(ad => ad.id), issues, allChannelInterval};
}

function updateStationBreaks(catalog: Catalog, station: Station, changes: Partial<BreakSettings>, now: number): Station {
  if (station.youtube) return station;
  const mode = changes.mode ?? station.mode;
  const breakInterval = changes.breakInterval ?? station.breakInterval ?? "auto";
  if (mode === station.mode && breakInterval === station.breakInterval) return station;
  const list = station.programIds.map(id => catalog.media[id]);
  const schedule = scheduleFor(catalog.id + "/" + station.id, list, catalog.adIds.map(id => catalog.media[id]), mode, breakInterval);
  const timeline = mode === station.mode ? retimeBreaks(station.timeline, schedule, now)
    : reviseTimeline(station.timeline, schedule, now);
  return {...station, mode, breakInterval, timeline};
}

export function setBreakSettings(catalog: Catalog, stationId: string, changes: Partial<BreakSettings>): Catalog {
  const station = catalog.stations.find(st => st.id === stationId);
  if (!station) return catalog;
  const updated = updateStationBreaks(catalog, station, changes, Date.now());
  if (updated === station) return catalog;
  return {...catalog, stations: catalog.stations.map(st => st.id === station.id ? updated : st)};
}

export function applyAllChannelInterval(catalog: Catalog, setting?: AllChannelInterval): Catalog {
  // A folder may have been closed when this was applied. Replay the change once, at its broadcast time.
  if (!setting || catalog.allChannelInterval?.id === setting.id) return catalog;
  const stations = catalog.stations.map(st => updateStationBreaks(catalog, st, {breakInterval: setting.interval}, setting.appliedAtMs));
  return {...catalog, stations, allChannelInterval: setting};
}

export function sampleCatalog(startMs: number, previous?: Catalog, allChannelInterval?: AllChannelInterval): Catalog {
  const groups = new Map<string, StationGroup>();
  for (const item of demoPrograms) {
    const id = "sample/" + item.id;
    const group = groups.get(item.channel) ?? {id: "station/" + item.channel, name: item.channel, programs: []};
    group.programs.push({...item, id});
    groups.set(item.channel, group);
  }
  for (const station of previous?.stations ?? []) {
    const group = groups.get(station.name);
    if (!group) continue;
    // At the next program boundary, introduce the first new show. Keep that rotation on reload.
    const added = group.programs.find(program => !station.programIds.includes(program.id));
    const firstId = added?.id ?? station.programIds[0];
    const offset = group.programs.findIndex(program => program.id === firstId);
    if (offset > 0) group.programs = [...group.programs.slice(offset), ...group.programs.slice(0, offset)];
  }
  return buildCatalog("sample", "Sample lineup", [...groups.values()], standardSpots, previous, [], startMs, allChannelInterval);
}
