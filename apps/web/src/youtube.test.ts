import {afterEach, expect, it, vi} from "vitest";
import {activeSchedule, getOnAir} from "@rabbit-ears/schedule";
import {buildCatalog, sampleCatalog} from "./catalog";
import {seedPagesYouTubeStations} from "./pagesYouTubeStations";
import {fetchYouTubeGroup, parseYouTubeSource, type YouTubeGroup} from "./youtube";
import {readEmbeddedPlaylist} from "./youtubePlaylist";
import {expiredLineups, reviseYouTubeStations, unavailableLineup, withYouTubeStations, youtubeRefreshMs} from "./youtubeCatalog";

vi.mock("./youtubePlaylist", () => ({readEmbeddedPlaylist: vi.fn()}));
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); vi.clearAllMocks(); });
const channel = "UC" + "z".repeat(22);
const signal = () => new AbortController().signal;

it("recognizes channel links, international handles and shared playlist links", () => {
  expect(parseYouTubeSource(" @Café ")).toEqual({kind: "handle", value: "@Café"});
  expect(parseYouTubeSource("youtube.com/@Caf%C3%A9/videos")).toEqual({kind: "handle", value: "@Café"});
  expect(parseYouTubeSource("https://youtube.com/channel/" + channel)).toEqual({kind: "channel", value: channel});
  expect(parseYouTubeSource("https://m.youtube.com/user/OldName")).toEqual({kind: "username", value: "OldName"});
  expect(parseYouTubeSource("https://youtube.com/c/OlderName")).toEqual({kind: "custom", value: "OlderName"});
  for (const link of ["youtube.com/playlist?list=PL_12", "youtu.be/vid?list=PL_12", "youtube.com/watch?v=vid&list=PL_12"]) {
    expect(parseYouTubeSource(link)).toEqual({kind: "playlist", value: "PL_12"});
  }
  for (const link of ["https://youtube.com.example/@someone", "https://example.com/?list=PL_12", "youtube.com/watch?v=vid",
    "youtube.com/@bad%2Fpath", "file://youtube.com/@someone", "https://u@youtube.com/@someone"]) {
    expect(() => parseYouTubeSource(link)).toThrow(/Paste a YouTube/);
  }
});

it("reads every uploads page, filters unplayable videos and preserves playlist order and repetitions", async () => {
  const calls: URL[] = [];
  const fetch = vi.fn(async (url: URL) => {
    calls.push(url);
    const video = (id: string, overrides = {}) => ({id, snippet: {title: id}, contentDetails: {duration: "PT1M2.5S"},
      status: {embeddable: true, privacyStatus: "public"}, ...overrides});
    switch (url.pathname.split("/").pop()) {
      case "channels": return Response.json({items: [{id: channel, snippet: {title: "My channel"},
        contentDetails: {relatedPlaylists: {uploads: "UU123"}}}]});
      case "playlistItems": {
        const second = url.searchParams.has("pageToken");
        const ids = second ? ["long", "ok"] : ["ok", "missing", "restricted", "live", "private", "disabled"];
        return Response.json({items: ids.map(videoId => ({contentDetails: {videoId}})), nextPageToken: second ? undefined : "next"});
      }
      case "videos": return Response.json({items: [
        video("long", {contentDetails: {duration: "P1DT2H3M4S"}}),
        video("disabled", {status: {embeddable: false, privacyStatus: "public"}}),
        video("private", {status: {embeddable: true, privacyStatus: "private"}}),
        video("restricted", {contentDetails: {duration: "PT3M", contentRating: {ytRating: "ytAgeRestricted"}}}),
        video("live", {snippet: {title: "Live", liveBroadcastContent: "live"}}), video("ok")
      ]});
      default: throw new Error("Unexpected endpoint");
    }
  });
  vi.stubGlobal("fetch", fetch);
  const group = await fetchYouTubeGroup("@MyChannel", "test", signal());
  expect(calls[0].searchParams.get("forHandle")).toBe("@MyChannel");
  expect(calls[1].searchParams.get("playlistId")).toBe("UU123");
  expect(calls[3].searchParams.get("pageToken")).toBe("next");
  expect(group).toMatchObject({id: "youtube/UU123", name: "My channel", youtube: {url: "https://www.youtube.com/channel/" + channel}});
  expect(group.programs.map(p => [p.youtubeId, p.durationMs])).toEqual([["ok", 62500], ["long", 93784000], ["ok", 62500]]);
});

it("discovers a handle's public uploads without a key and strips tracking parameters", async () => {
  const fetch = vi.fn().mockResolvedValueOnce(Response.json({status: "ok", feed: {link: "https://www.youtube.com/channel/" + channel}}))
    .mockResolvedValueOnce(Response.json({title: "Uploads from Studio", author_name: "Studio"}));
  vi.stubGlobal("fetch", fetch);
  vi.mocked(readEmbeddedPlaylist).mockResolvedValueOnce([{id: "yt/clip", youtubeId: "clip", title: "Episode", durationMs: 42000}]);
  const group = await fetchYouTubeGroup("youtube.com/@Studio/videos?si=private-share-token", undefined, signal());
  expect(group).toMatchObject({id: "youtube/UU" + channel.slice(2), name: "Studio", youtube: {url: "https://www.youtube.com/channel/" + channel}});
  const [discovery, embed] = fetch.mock.calls.map(([url]) => url as URL);
  expect(discovery.searchParams.get("rss_url")).toBe("https://www.youtube.com/@Studio");
  expect(embed.hostname).toBe("www.youtube.com");
  expect(readEmbeddedPlaylist).toHaveBeenCalledOnce();
});

it("gets the three newest playable Pages uploads with a configured key", async () => {
  vi.stubEnv("MODE", "pages");
  const channelId = "UCh8f8vssLddD2PbnU3Ag_Bw";
  const uploads = "UU" + channelId.slice(2);
  const page = (ids: string[], nextPageToken: string) => Response.json({
    items: ids.map(videoId => ({contentDetails: {videoId}})), nextPageToken
  });
  const videos = (ids: string[]) => Response.json({items: ids.map(id => ({
    id, snippet: {title: id}, contentDetails: {duration: "PT1M"}, status: {embeddable: id !== "blocked", privacyStatus: "public"}
  }))});
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json({items: [{id: channelId, snippet: {title: "Cleetus McFarland"},
      contentDetails: {relatedPlaylists: {uploads}}}]}))
    .mockResolvedValueOnce(page(["blocked", "newest", "second"], "next"))
    .mockResolvedValueOnce(videos(["blocked", "newest", "second"]))
    .mockResolvedValueOnce(page(["third", "older"], "archive"))
    .mockResolvedValueOnce(videos(["third", "older"]));
  vi.stubGlobal("fetch", fetch);
  const group = await fetchYouTubeGroup(channelId, "test", signal());
  expect(group.programs.map(video => video.youtubeId)).toEqual(["newest", "second", "third"]);
  expect(fetch).toHaveBeenCalledTimes(5);
});

it("rejects inaccessible playlists and falls back to a public embed when an optional key runs out of quota", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  const link = "youtube.com/playlist?list=PL_missing";
  fetch.mockResolvedValueOnce(Response.json({items: []}));
  await expect(fetchYouTubeGroup(link, "key", signal())).rejects.toThrow(/private or unavailable/);
  fetch.mockResolvedValueOnce(new Response(null, {status: 404}));
  await expect(fetchYouTubeGroup(link, undefined, signal())).rejects.toThrow(/private or unavailable/);
  fetch.mockResolvedValueOnce(Response.json({error: {errors: [{reason: "quotaExceeded"}]}}, {status: 403}));
  fetch.mockResolvedValueOnce(Response.json({title: "Public playlist"}));
  vi.mocked(readEmbeddedPlaylist).mockResolvedValueOnce([{id: "yt/clip", title: "Clip", durationMs: 1000}]);
  await expect(fetchYouTubeGroup(link, "key", signal())).resolves.toMatchObject({name: "Public playlist"});
  expect(fetch.mock.calls.map(([url]) => (url as URL).hostname)).not.toContain("api.rss2json.com");
});

it("keeps dial numbers across folder growth, deduplicates imports and hands off a refresh at the program boundary", () => {
  const now = Date.UTC(2025, 0, 1);
  const clock = vi.spyOn(Date, "now").mockReturnValue(now);
  const program = (id: string) => ({id, youtubeId: id, title: id, durationMs: 100_000});
  const base = buildCatalog("local", "Folder", ["A", "B"].map(id => ({id, name: id, programs: [program(id)]})), []);
  const group: YouTubeGroup = {id: "youtube/one", name: "Music", programs: [program("old")], youtube: {url: "link", refreshedAt: now}};
  const saved = reviseYouTubeStations(undefined, base, group.id, group);
  const grown = buildCatalog("local", "Folder", ["A", "B", "C"].map(id => ({id, name: id, programs: [program(id)]})), [], base);
  expect(withYouTubeStations(grown, saved).stations.map(s => [s.id, s.number])).toEqual([["A", 2], ["B", 3], [group.id, 4], ["C", 5]]);
  clock.mockReturnValue(now + 1500);
  const edited = reviseYouTubeStations(saved, grown, group.id, {...group, programs: [program("new")]});
  expect(edited.stations).toHaveLength(1);
  const station = edited.stations[0];
  expect(station).toMatchObject({number: 4, mode: "off"});
  const handoff = station.timeline.pending!.epochMs;
  expect(getOnAir(activeSchedule(station.timeline, handoff - 1), handoff - 1).segment.mediaId).toBe("old");
  expect(getOnAir(activeSchedule(station.timeline, handoff), handoff).segment.mediaId).toBe("new");
  expect(edited.media.old).toBeDefined();
  clock.mockReturnValue(now + 31 * youtubeRefreshMs);
  const [expired] = expiredLineups(edited);
  const offline = reviseYouTubeStations(edited, grown, expired.id, unavailableLineup(expired, 0));
  expect(offline.media.new).toBeUndefined();
  expect(offline.media.old).toBeUndefined();
  expect(offline.stations[0]).toMatchObject({number: 4, youtube: {url: "link", unavailable: true}});
  const restored = reviseYouTubeStations(offline, grown, group.id, {...group, youtube: {...group.youtube, refreshedAt: Date.now()}});
  expect(restored.stations[0].timeline.pending).toBeUndefined();
  expect(restored.stations[0].number).toBe(4);
  const removed = reviseYouTubeStations(edited, grown, group.id);
  expect(withYouTubeStations(grown, removed).stations.map(s => s.number)).toEqual([2, 3, 5]);
});

it("adds missing Pages stations around existing imports and remembers a removed default", () => {
  const local = sampleCatalog(Date.now());
  const savedChannel = "UC6107grRI4m0o2-emgoDnAA";
  const saved: YouTubeGroup = {id: "youtube/UU" + savedChannel.slice(2), name: "SmarterEveryDay",
    programs: [{id: "yt/saved", youtubeId: "saved", title: "Saved episode", durationMs: 60_000}],
    youtube: {url: "https://www.youtube.com/channel/" + savedChannel, refreshedAt: Date.now()}};
  const imported = reviseYouTubeStations(undefined, local, saved.id, saved);
  const seeded = seedPagesYouTubeStations(imported, local);
  expect(seeded.stations.map(st => [st.name, st.number])).toEqual([["SmarterEveryDay", 5], ["Cleetus McFarland", 6]]);
  expect(seeded.stations[0]).toEqual(imported.stations[0]);
  const removed = reviseYouTubeStations(seeded, local, saved.id);
  expect(seedPagesYouTubeStations(removed, local)).toBe(removed);
  expect(removed.stations.map(st => st.number)).toEqual([6]);
});

it("refreshes a previously dated starter immediately and keeps its channel number", () => {
  const local = sampleCatalog(Date.now());
  const seeded = seedPagesYouTubeStations(undefined, local);
  const legacy = {...seeded, stations: seeded.stations.map(st => ({
    ...st, youtube: {url: st.youtube!.url, refreshedAt: Date.now()}
  }))};
  const migrated = seedPagesYouTubeStations(legacy, local);
  expect(expiredLineups(migrated)).toEqual([]);
  const first = migrated.stations[0];
  expect(first.youtube).toMatchObject({refreshedAt: 0, starter: true});
  const group = {id: first.id, name: first.name, youtube: {url: first.youtube!.url, refreshedAt: Date.now()},
    programs: [{id: "yt/latest", youtubeId: "latest", title: "New upload", durationMs: 60_000}]};
  const live = reviseYouTubeStations(migrated, local, first.id, group);
  expect(live.stations[0].number).toBe(first.number);
  expect(live.stations[0].timeline.pending).toBeUndefined();
  expect(live.stations[0].timeline.current.segments[0].mediaId).toBe("yt/latest");
  expect(seedPagesYouTubeStations(live, local)).toBe(live);
});
