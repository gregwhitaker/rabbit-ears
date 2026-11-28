import {buildCatalog, type Catalog} from "./catalog";
import {reviseYouTubeStations, youtubeLibraryId} from "./youtubeCatalog";

// A first-time visitor can tune in before the daily uploads refresh runs.
const channels = [
  {
    channelId: "UCh8f8vssLddD2PbnU3Ag_Bw", name: "Cleetus McFarland",
    videos: [
      {youtubeId: "25Iy2DqMMQg", title: "So... We Bought an Abandoned Racetrack!!! (our new home)", durationMs: 838_000},
      {youtubeId: "w5Z_YRTdKKQ", title: "Cleetus vs. Carson HEATED Oval Track Battle!", durationMs: 1_927_000},
      {youtubeId: "S96e8LBna9E", title: "Lumberjack vs. Bugatti - 24 Hour Racecar Challenge", durationMs: 5_513_000}
    ]
  },
  {
    channelId: "UC6107grRI4m0o2-emgoDnAA", name: "SmarterEveryDay",
    videos: [
      {youtubeId: "MFzDaBzBlL0", title: "The Backwards Brain Bicycle - Smarter Every Day 133", durationMs: 478_000},
      {youtubeId: "XwBZx1cXEdM", title: "Why Do Spinning Things Do This? - Smarter Every Day 312", durationMs: 1_214_000},
      {youtubeId: "J5xUnREwFhw", title: "New Weather Balloons Are MINDBLOWING - Smarter Every Day 318", durationMs: 4_374_000}
    ]
  }
];

export function seedPagesYouTubeStations(previous: Catalog | undefined, local: Catalog): Catalog {
  let catalog = previous ?? buildCatalog(youtubeLibraryId, "YouTube", [], []);
  for (const {channelId, name, videos} of channels) {
    const id = "youtube/UU" + channelId.slice(2);
    // Imports and removals both reserve the source's dial number.
    if (catalog.numbers[id] !== undefined) continue;
    const youtube = {url: "https://www.youtube.com/channel/" + channelId, refreshedAt: Date.now()};
    const programs = videos.map(video => ({...video, id: "yt/" + video.youtubeId}));
    catalog = reviseYouTubeStations(catalog, local, id, {id, name, programs, youtube});
  }
  return catalog;
}
