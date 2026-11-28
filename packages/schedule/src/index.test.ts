import {describe, expect, it} from "vitest";
import {activeSchedule, compileSchedule, getGuideListing, getOnAir, retimeBreaks, reviseTimeline, type Commercial} from "./index";

const movie = {id: "movie", durationMs: 120_000, cuePointsMs: [40_000]};
const spot: Commercial = {id: "spot", decade: 1980, durationMs: 30_000};
const make = () => compileSchedule("channel", [movie], [spot], "mixed", 1000);
const minute = 60_000;

describe("wall-clock channel tuning", () => {
  it("finds the live program, an in-progress ad, and the exact source in-point after the break", () => {
    const schedule = make();
    const cases: [number,string,number][] = [
      [1000,"movie",0], [40_999,"movie",39_999], [41_000,"spot",0], [61_000,"spot",20_000],
      [71_000,"movie",40_000], [76_000,"movie",45_000], [151_000,"spot",0], [181_000,"movie",0]
    ];
    for (const [now, id, offset] of cases) {
      const slot = getOnAir(schedule, now);
      expect([slot.segment.mediaId, slot.sourceTimeMs]).toEqual([id, offset]);
      expect(slot.endsAtMs).toBeGreaterThan(now);
    }
  });
  it("preserves the same phase across long absences, restarts, and times before the epoch", () => {
    const schedule = make();
    const later = getOnAir(JSON.parse(JSON.stringify(schedule)), 61_000 + 800 * schedule.durationMs);
    expect(later.sourceTimeMs).toBe(20_000);
    expect(getOnAir(schedule, 999).sourceTimeMs).toBe(29_999);
  });
  it("rotates every eligible spot even on a single-file channel", () => {
    const ads: Commercial[] = [spot, {...spot, id:"70", decade:1970}, {...spot, id:"90", decade:1990}];
    const result = compileSchedule("channel", [{...movie,cuePointsMs:[]}], ads, "mixed");
    const ids = result.segments.filter(s => s.kind === "commercial").map(s => s.mediaId);
    expect(new Set(ids)).toEqual(new Set(["spot","70","90"]));
    expect(ids.filter(id => id === "spot").length).toBeGreaterThan(ids.filter(id => id === "90").length);
    for (let i = 0; i < ids.length; i++) expect(ids[i]).not.toBe(ids[(i + 1) % ids.length]);
    const era = compileSchedule("channel", [movie], ads, 1990);
    expect(era.segments.filter(s => s.kind === "commercial").every(s => s.mediaId === "90")).toBe(true);
  });
  it("keeps programs continuous on channels without eligible commercials", () => {
    for (const mode of ["off", 1970] as const) {
      const longProgram = {id: "feature", durationMs: 90 * minute};
      const schedule = compileSchedule("channel", [movie, longProgram], [spot], mode);
      expect(schedule.segments.map(s => s.durationMs)).toEqual([movie.durationMs, longProgram.durationMs]);
    }
    expect(() => compileSchedule("empty", [{id:"bad", durationMs:NaN}], [], "off")).toThrow();
  });
  it("activates a revision at the next program boundary, including a mid-roll and trailing break", () => {
    const first = make();
    const next = compileSchedule("channel", [movie], [], "off", 99);
    const revision = reviseTimeline({current: first}, next, 60_000);
    expect(activeSchedule(revision, 180_999)).toBe(first);
    expect(revision.pending?.epochMs).toBe(181_000);
    expect(getOnAir(activeSchedule(revision, 183_000), 183_000).sourceTimeMs).toBe(2000);
    expect(reviseTimeline(revision, next, 68_000)).toBe(revision);
    expect(reviseTimeline(revision, first, 68_000)).toEqual({current: first});
  });
});

describe("TV guide listings", () => {
  const short = {id: "short", durationMs: 20_000};
  const current = compileSchedule("guide", [movie, short], [spot], "mixed", 1000);

  it("lists full airings, the return from a break, and the first program of the next loop", () => {
    const cases: [number, string, string, number, number][] = [
      [1000, "movie", "short", 181_000, 0],
      [41_000, "spot", "movie", 71_000, 40_000],
      [71_000, "movie", "short", 181_000, 0],
      [151_000, "spot", "short", 181_000, 0],
      [181_000, "short", "movie", 231_000, 0]
    ];
    for (const [now, onAir, upNext, at, inPoint] of cases) {
      const {live, next, nextAtMs} = getGuideListing({current}, now);
      expect([live.segment.mediaId, next.segment.mediaId, nextAtMs, next.sourceTimeMs])
        .toEqual([onAir, upNext, at, inPoint]);
    }
  });

  it("shows a pending lineup before it airs and a mid-program handoff at its actual return time", () => {
    const replacement = compileSchedule("guide", [{...short, id: "premiere"}], [], "off", 0);
    const revision = reviseTimeline({current}, replacement, 120_000);
    expect(getGuideListing(revision, 120_000)).toMatchObject({
      nextAtMs: 181_000, next: {segment: {mediaId: "premiere"}, sourceTimeMs: 0}
    });
    const retimed = retimeBreaks({current}, compileSchedule("guide", [movie, short], [], "off"), 50_000);
    expect(getGuideListing(retimed, 60_000)).toMatchObject({
      live: {segment: {kind: "commercial"}}, nextAtMs: 71_000, next: {segment: {mediaId: "movie"}, sourceTimeMs: 40_000}
    });
  });
});

describe("channel break intervals", () => {
  const clip = {id: "clip", durationMs: 90_000};

  it.each([
    {durationMs: 4500, lengths: [4500]},
    {durationMs: 10_000, lengths: [10_000]},
    {durationMs: 20_000, lengths: [10_000, 10_000]},
    {durationMs: 25_000, lengths: [10_000, 10_000, 5000]}
  ])("spaces commercials by program time in a $durationMs ms clip", ({durationMs, lengths}) => {
    const schedule = compileSchedule("ch", [{...clip, durationMs}], [spot], "mixed", 0, 10);
    const parts = schedule.segments.filter(s => s.kind === "program");
    expect(parts.map(s => s.sourceInMs)).toEqual(lengths.map((_, i) => i * 10_000));
    expect(parts.map(s => s.durationMs)).toEqual(lengths);
    expect(schedule.segments.filter(s => s.kind === "commercial")).toHaveLength(lengths.length);
  });

  it("respects explicit cues, empty cue files and the selected commercial rotation", () => {
    for (const cuePointsMs of [[12_000], []]) {
      const schedule = compileSchedule("ch", [{...clip, cuePointsMs}], [spot], 1980, 0, 5);
      expect(schedule.segments.filter(s => s.kind === "program").map(s => s.sourceInMs)).toEqual([0, ...cuePointsMs]);
    }
    for (const mode of ["off", 1970] as const) {
      expect(compileSchedule("ch", [clip], [spot], mode, 0, 5).segments).toHaveLength(1);
    }
  });

  it("keeps the current frame when shortening or restoring the interval on air", () => {
    const original = compileSchedule("ch", [clip], [spot], "mixed", 1000);
    const shorter = compileSchedule("ch", [clip], [spot], "mixed", 0, 10);
    const now = 25_000;
    const tuned = retimeBreaks({current: original}, shorter, now);
    const live = getOnAir(tuned.current, now);
    expect(live).toMatchObject({sourceTimeMs: 24_000, sourceStartMs: getOnAir(original, now).sourceStartMs});
    expect(getOnAir(tuned.current, now + 6000)).toMatchObject({segment: {kind: "commercial"}, sourceTimeMs: 0});
    const resume = now + 6000 + spot.durationMs;
    expect(getOnAir(tuned.current, resume)).toMatchObject({segment: {mediaId: clip.id}, sourceTimeMs: 30_000});
    const restored = retimeBreaks(tuned, original, resume + 1200);
    expect(getOnAir(restored.current, resume + 1200)).toMatchObject({sourceTimeMs: 31_200, endsAtMs: resume + 60_000});
  });

  it("finishes the airing break before applying the latest interval and survives a rescan or reload", () => {
    const first = compileSchedule("ch", [clip], [spot], "mixed", 0, 10);
    const longer = compileSchedule("ch", [clip], [spot], "mixed", 0, 30);
    const timeline = retimeBreaks({current: first}, longer, 15_000);
    const chosen = compileSchedule("ch", [clip], [spot], "mixed", 0, 15);
    const latest = retimeBreaks(timeline, chosen, 21_000);
    expect(timeline.pendingAtMs).toBe(40_000);
    expect(latest.pendingAtMs).toBe(40_000);
    expect(reviseTimeline(latest, chosen, 22_000)).toBe(latest);
    const saved = JSON.parse(JSON.stringify(latest));
    expect(getOnAir(activeSchedule(saved, 39_999), 39_999)).toMatchObject({segment: {kind: "commercial"}, sourceTimeMs: 29_999});
    expect(getOnAir(activeSchedule(saved, 40_000), 40_000)).toMatchObject({segment: {kind: "program"}, sourceTimeMs: 10_000});
    expect(getOnAir(activeSchedule(saved, 45_000), 45_000)).toMatchObject({segment: {kind: "commercial"}, sourceTimeMs: 0});
  });
});

describe("automatic commercial breaks", () => {
  it.each([
    {runtime: 20 * minute - 1, cuts: []},
    {runtime: 20 * minute, cuts: [10 * minute]},
    {runtime: 22 * minute, cuts: [11 * minute]},
    {runtime: 45 * minute + 1, cuts: [15 * minute, 30 * minute + 1]},
    {runtime: 90 * minute, cuts: [15, 30, 45, 60, 75].map(n => n * minute)}
  ])("schedules each source millisecond once for a program lasting $runtime ms", ({runtime, cuts}) => {
    const schedule = compileSchedule("channel", [{id: "feature", durationMs: runtime}], [spot], "mixed", 0);
    const starts = [0, ...cuts];
    const ends = [...cuts, runtime];
    expect(schedule.segments).toHaveLength(starts.length * 2);
    for (const [index, source] of starts.entries()) {
      const wallTime = source + index * spot.durationMs;
      expect(getOnAir(schedule, wallTime)).toMatchObject({segment: {kind: "program", mediaId: "feature"}, sourceTimeMs: source});
      expect(getOnAir(schedule, ends[index] + index * spot.durationMs)).toMatchObject({
        segment: {kind: "commercial", mediaId: spot.id}, sourceTimeMs: 0
      });
    }
    expect(schedule.durationMs).toBe(runtime + starts.length * spot.durationMs);
  });

  it("honors custom cue times and an explicitly empty cue list on long programs", () => {
    for (const cuePointsMs of [[7 * minute, 40 * minute], []]) {
      const program = {id: "movie", durationMs: 45 * minute, cuePointsMs};
      const schedule = compileSchedule("channel", [program], [spot], 1980);
      expect(schedule.segments.filter(s => s.kind === "program").map(s => s.sourceInMs)).toEqual([0, ...cuePointsMs]);
      expect(schedule.segments.filter(s => s.kind === "commercial")).toHaveLength(cuePointsMs.length + 1);
    }
  });

  it("lets an airing on the old schedule finish before introducing the new breaks", () => {
    const program = {id: "episode", durationMs: 22 * minute};
    const old = compileSchedule("channel", [{...program, cuePointsMs: []}], [spot], "mixed", 0);
    const updated = compileSchedule("channel", [program], [spot], "mixed", 0);
    const timeline = reviseTimeline({current: old}, updated, 10 * minute);
    expect(activeSchedule(timeline, 11 * minute)).toBe(old);
    const nextAiring = program.durationMs + spot.durationMs;
    const nextBreak = nextAiring + 11 * minute;
    expect(getOnAir(activeSchedule(timeline, nextBreak), nextBreak).segment.kind).toBe("commercial");
  });
});
