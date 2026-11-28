export type Decade = 1970 | 1980 | 1990;
export type BreakMode = Decade | "mixed" | "off";
// Fixed intervals are measured in seconds of the program itself.
export const breakIntervals = ["auto", 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800] as const;
export type BreakInterval = (typeof breakIntervals)[number];

export interface Program {
  id: string;
  durationMs: number;
  cuePointsMs?: readonly number[];
}

export interface Commercial extends Program {
  decade: Decade;
}

export interface Segment {
  kind: "program" | "commercial";
  mediaId: string;
  sourceInMs: number;
  startMs: number;
  durationMs: number;
}

export interface Schedule {
  epochMs: number;
  durationMs: number;
  segments: Segment[];
}

export interface Timeline {
  current: Schedule;
  pending?: Schedule;
  /** A mid-program handoff can activate later than the incoming schedule's phase origin. */
  pendingAtMs?: number;
}

export function stableHash(value: string): number {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) {
    hash = Math.imul(hash ^ value.charCodeAt(i), 16777619);
  }
  return hash >>> 0;
}

function adRotation(ads: readonly Commercial[], mode: BreakMode, key: string) {
  if (mode === "off") return [];
  const eligible = ads.filter(ad => ad.durationMs >= 1 && Number.isFinite(ad.durationMs) &&
    (mode === "mixed" || ad.decade === mode));
  if (!eligible.length) return [];
  const preferred = eligible.filter(ad => ad.decade !== 1990);
  const weighted = mode === "mixed" && preferred.length < eligible.length
    ? [...eligible, ...preferred] : [...eligible];
  const cycle = weighted.filter((ad, i) => i === 0 || ad.id !== weighted[i - 1].id);
  if (cycle.length > 1 && cycle[0].id === cycle[cycle.length - 1].id) cycle.pop();
  const offset = stableHash(key) % cycle.length;
  return [...cycle.slice(offset), ...cycle.slice(0, offset)];
}

const automaticBreakMinimumMs = 20 * 60_000;
const targetProgramBlockMs = 15 * 60_000;
// Bound the number of generated segments for files that report corrupt durations.
const maxGeneratedBlocks = 50_000;

function midrollCues(program: Program, length: number, interval: BreakInterval): number[] {
  if (program.cuePointsMs != null) {
    return [...new Set(program.cuePointsMs.map(Math.round))]
      .filter(cue => cue > 0 && cue < length).sort((a, b) => a - b);
  }
  if (interval !== "auto") {
    const intervalMs = interval * 1000;
    const blocks = Math.ceil(length / intervalMs);
    const spacingMs = intervalMs * Math.ceil(blocks / maxGeneratedBlocks);
    return Array.from({length: Math.ceil(length / spacingMs) - 1}, (_, i) => spacingMs * (i + 1));
  }
  if (length < automaticBreakMinimumMs) return [];
  const blocks = Math.min(maxGeneratedBlocks, Math.max(2, Math.round(length / targetProgramBlockMs)));
  return Array.from({length: blocks - 1}, (_, i) => Math.round(length * ((i + 1) / blocks)));
}

export function compileSchedule(
  key: string, programs: readonly Program[], ads: readonly Commercial[], mode: BreakMode, epochMs?: number,
  interval: BreakInterval = "auto"
): Schedule {
  const spots = adRotation(ads, mode, key);
  const parts = programs.flatMap(program => {
    const length = Math.round(program.durationMs);
    if (!Number.isFinite(length) || length < 1) return [];
    const cues = spots.length ? midrollCues(program, length, interval) : [];
    const boundaries = [0, ...cues, length];
    return boundaries.slice(1).map((end, i) => ({
      mediaId: program.id, inPoint: boundaries[i], duration: end - boundaries[i]
    }));
  });
  if (!parts.length) throw new Error("A channel needs a program with a playable duration.");
  // Repeat short lineups far enough to rotate through their whole commercial pool.
  const passes = Math.max(1, Math.ceil(spots.length / parts.length));
  const segments: Segment[] = [];
  let durationMs = 0;
  let spotIndex = 0;
  function append(kind: Segment["kind"], mediaId: string, sourceInMs: number, duration: number) {
    segments.push({kind, mediaId, sourceInMs, startMs: durationMs, durationMs: duration});
    durationMs += duration;
  }
  function appendSpot() {
    const spot = spots[spotIndex++ % spots.length];
    append("commercial", spot.id, 0, Math.round(spot.durationMs));
  }
  for (let pass = 0; pass < passes; pass++) {
    for (const part of parts) {
      append("program", part.mediaId, part.inPoint, part.duration);
      if (spots.length) appendSpot();
    }
  }
  if (spots.length > 1 && segments[segments.length - 1].mediaId === spots[0].id) appendSpot();
  return {segments, durationMs, epochMs: epochMs ?? Date.UTC(2000, 0, 1) - stableHash(key) % durationMs};
}

export function getOnAir(schedule: Schedule, nowMs: number) {
  const elapsed = nowMs - schedule.epochMs;
  const position = ((elapsed % schedule.durationMs) + schedule.durationMs) % schedule.durationMs;
  let low = 0;
  let high = schedule.segments.length;
  while (low + 1 < high) {
    const mid = Math.floor((low + high) / 2);
    if (schedule.segments[mid].startMs <= position) low = mid;
    else high = mid;
  }
  const segment = schedule.segments[low];
  const elapsedInSegment = position - segment.startMs;
  const sourceTimeMs = segment.sourceInMs + elapsedInSegment;
  return {
    segment, index: low,
    sourceTimeMs,
    sourceStartMs: nowMs - sourceTimeMs,
    startsAtMs: nowMs - elapsedInSegment,
    endsAtMs: nowMs + segment.durationMs - elapsedInSegment
  };
}

export function activeSchedule(timeline: Timeline, nowMs: number): Schedule {
  return timeline.pending && nowMs >= (timeline.pendingAtMs ?? timeline.pending.epochMs) ? timeline.pending : timeline.current;
}

function nextProgramTime(schedule: Schedule, live: ReturnType<typeof getOnAir>, includeResumes: boolean) {
  let at = live.endsAtMs;
  for (let step = 1; step <= schedule.segments.length; step++) {
    const slot = schedule.segments[(live.index + step) % schedule.segments.length];
    if (slot.kind === "program" && (includeResumes || slot.sourceInMs === 0)) break;
    at += slot.durationMs;
  }
  return at;
}

export function getGuideListing(timeline: Timeline, nowMs: number) {
  const schedule = activeSchedule(timeline, nowMs);
  const live = getOnAir(schedule, nowMs);
  // During a break, list the show that follows it, even when it resumes mid-program.
  const includeResumes = live.segment.kind === "commercial";
  let nextAtMs = nextProgramTime(schedule, live, includeResumes);
  const handoff = timeline.pendingAtMs ?? timeline.pending?.epochMs;
  if (timeline.pending && schedule !== timeline.pending && handoff !== undefined && handoff <= nextAtMs) {
    const incoming = getOnAir(timeline.pending, handoff);
    nextAtMs = incoming.segment.kind === "program" && (includeResumes || incoming.sourceTimeMs === 0)
      ? handoff : nextProgramTime(timeline.pending, incoming, includeResumes);
  }
  const next = getOnAir(activeSchedule(timeline, nextAtMs), nextAtMs);
  return {live, next, nextAtMs};
}

function sameLineup(a: Schedule, b: Schedule) {
  return a.durationMs === b.durationMs && a.segments.length === b.segments.length &&
    a.segments.every((s, i) => {
      const other = b.segments[i];
      return s.mediaId === other.mediaId && s.kind === other.kind &&
        s.sourceInMs === other.sourceInMs && s.durationMs === other.durationMs;
    });
}

export function reviseTimeline(previous: Timeline | undefined, next: Schedule, nowMs: number): Timeline {
  if (!previous) return {current: next};
  const current = activeSchedule(previous, nowMs);
  if (sameLineup(current, next)) return {current};
  if (previous.pending && previous.pending !== current && sameLineup(previous.pending, next)) return previous;
  const onAir = getOnAir(current, nowMs);
  const boundary = nextProgramTime(current, onAir, false);
  return {current, pending: {...next, epochMs: boundary}};
}

/** Change the spacing without moving the viewer to another frame or cutting off a commercial. */
export function retimeBreaks(previous: Timeline, next: Schedule, nowMs: number): Timeline {
  const current = activeSchedule(previous, nowMs);
  if (previous.pending && previous.pending !== current && previous.pendingAtMs === undefined) {
    // A playlist or commercial rotation change already has a promised program boundary.
    return reviseTimeline(previous, next, nowMs);
  }
  if (sameLineup(current, next)) return {current};
  let handoff = nowMs;
  let live = getOnAir(current, handoff);
  while (live.segment.kind === "commercial") {
    if (live.endsAtMs <= handoff) return reviseTimeline(previous, next, nowMs);
    handoff = live.endsAtMs;
    live = getOnAir(current, handoff);
  }
  const part = next.segments.find(s => s.kind === "program" && s.mediaId === live.segment.mediaId &&
    s.sourceInMs <= live.sourceTimeMs && live.sourceTimeMs < s.sourceInMs + s.durationMs);
  if (!part) return reviseTimeline(previous, next, nowMs);
  const aligned = {...next, epochMs: handoff - (part.startMs + live.sourceTimeMs - part.sourceInMs)};
  return handoff === nowMs ? {current: aligned} : {current, pending: aligned, pendingAtMs: handoff};
}
