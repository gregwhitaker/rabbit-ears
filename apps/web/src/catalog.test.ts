import {afterEach, expect, it, vi} from "vitest";
import {activeSchedule, getOnAir} from "@rabbit-ears/schedule";
import {applyAllChannelInterval, buildCatalog, setBreakSettings, type Media, type StationGroup} from "./catalog";

const start = Date.UTC(2025, 5, 1);
const channel = (name: string): StationGroup => ({
  id: name, name, programs: [{id: name + "/clip", title: name, durationMs: 60_000}]
});
const groups = [channel("One"), channel("Two")];
const ads: Media[] = [{id: "spot", title: "Spot", decade: 1980, durationMs: 8000}];
afterEach(() => { vi.restoreAllMocks(); });

it("updates every channel at one broadcast instant, including one that is already in a break", () => {
  vi.spyOn(Date, "now").mockReturnValue(start);
  const library = buildCatalog("disk", "Videos", groups, ads, undefined, [], start);
  const previous = setBreakSettings(library, "Two", {breakInterval: 10});
  const now = start + 10_000;
  const updated = applyAllChannelInterval(previous, {id: "all", interval: 15, appliedAtMs: now});
  const before = previous.stations.map(s => getOnAir(activeSchedule(s.timeline, now), now));
  expect(before.map(slot => slot.segment.kind)).toEqual(["program", "commercial"]);
  for (const [index, station] of updated.stations.entries()) {
    const slot = getOnAir(activeSchedule(station.timeline, now), now);
    expect(station.breakInterval).toBe(15);
    expect([slot.segment.mediaId, slot.sourceTimeMs]).toEqual([before[index].segment.mediaId, before[index].sourceTimeMs]);
  }
  expect(updated.stations[1].timeline.pendingAtMs).toBe(before[1].endsAtMs);
  const resume = before[1].endsAtMs;
  expect(getOnAir(activeSchedule(updated.stations[1].timeline, resume), resume)).toMatchObject({
    segment: {mediaId: "Two/clip"}, sourceTimeMs: 20_000
  });
});

it("restores later channel choices, gives new stations the default, and can apply the same interval again", () => {
  vi.spyOn(Date, "now").mockReturnValue(start);
  const library = buildCatalog("disk", "Videos", groups, ads);
  const setting = {id: "first", interval: 30 as const, appliedAtMs: start};
  const customized = setBreakSettings(applyAllChannelInterval(library, setting), "Two", {mode: "off", breakInterval: 5});
  const restored = buildCatalog("disk", "Videos", [...groups, channel("Three")], ads, JSON.parse(JSON.stringify(customized)),
    [], undefined, setting);
  expect(restored.stations.map(s => s.breakInterval)).toEqual([30, 5, 30]);
  const reapplied = applyAllChannelInterval(restored, {...setting, id: "second"});
  expect(reapplied.stations.map(s => s.breakInterval)).toEqual([30, 30, 30]);
  expect(reapplied.stations[1].mode).toBe("off");
});
