import {afterEach, expect, it, vi} from "vitest";
import {activeSchedule, getGuideListing, getOnAir} from "@rabbit-ears/schedule";
import {applyAllChannelInterval, buildCatalog, sampleCatalog, setBreakSettings, type Media, type StationGroup} from "./catalog";

const start = Date.UTC(2025, 5, 1);
const channel = (name: string): StationGroup => ({
  id: name, name, programs: [{id: name + "/clip", title: name, durationMs: 60_000}]
});
const groups = [channel("One"), channel("Two")];
const ads: Media[] = [{id: "spot", title: "Spot", decade: 1980, durationMs: 8000}];
afterEach(() => { vi.restoreAllMocks(); });

it("introduces the new sample shows at the next airing and keeps their rotation after a reload", () => {
  const clock = vi.spyOn(Date, "now").mockReturnValue(start);
  const fresh = sampleCatalog(start);
  const oldGroups = fresh.stations.map(st => ({
    id: st.id, name: st.name, programs: [fresh.media[st.programIds[0]]]
  }));
  const old = buildCatalog("sample", fresh.name, oldGroups, fresh.adIds.map(id => fresh.media[id]), undefined, [], start);
  const now = start + 5000;
  clock.mockReturnValue(now);
  const revised = sampleCatalog(start, old);
  for (const [index, station] of revised.stations.entries()) {
    const [original, added] = fresh.stations[index].programIds;
    const listing = getGuideListing(station.timeline, now);
    expect(listing.live).toEqual(getOnAir(old.stations[index].timeline.current, now));
    expect(listing.next.segment.mediaId).toBe(added);
    const after = listing.nextAtMs + 3000;
    clock.mockReturnValue(after);
    const restored = sampleCatalog(start, JSON.parse(JSON.stringify(revised)));
    expect(getGuideListing(restored.stations[index].timeline, after)).toMatchObject({
      live: {segment: {mediaId: added}, sourceTimeMs: 3000}, next: {segment: {mediaId: original}}
    });
  }
});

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
