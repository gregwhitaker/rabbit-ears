import type {Media, StationGroup} from "./catalog";

type Source = {kind: "playlist" | "channel" | "handle" | "username"; value: string};
export type YouTubeGroup = StationGroup & {youtube: NonNullable<StationGroup["youtube"]>};
export class YouTubeLineupUnavailable extends Error {}
const badLink = "Paste a YouTube channel link, @handle, or playlist link.";
const idPattern = /^[\w-]+$/;

export function parseYouTubeSource(input: string): Source {
  const value = input.trim();
  if (/^@[^\s/?#@]+$/u.test(value)) return {kind: "handle", value};
  if (/^UC[\w-]{22}$/.test(value)) return {kind: "channel", value};
  let url: URL;
  try { url = new URL(value.includes("://") ? value : "https://" + value); }
  catch { throw new Error(badLink); }
  const hosts = ["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "youtu.be"];
  if (!hosts.includes(url.hostname) || !["https:", "http:"].includes(url.protocol) || url.username || url.password || url.port) {
    throw new Error(badLink);
  }
  const list = url.searchParams.get("list");
  if (list && idPattern.test(list)) return {kind: "playlist", value: list};
  if (url.hostname !== "youtu.be") {
    let path: string[];
    try { path = url.pathname.split("/").filter(Boolean).map(decodeURIComponent); }
    catch { throw new Error(badLink); }
    if (/^@[^\s/?#@]+$/u.test(path[0] ?? "")) return {kind: "handle", value: path[0]};
    if (path[0] === "channel" && /^UC[\w-]{22}$/.test(path[1] ?? "")) return {kind: "channel", value: path[1]};
    if (path[0] === "user" && path[1]) return {kind: "username", value: path[1]};
    if (path[0] === "c") throw new Error("For an older custom channel link, paste the channel’s @handle.");
  }
  throw new Error(badLink);
}

interface ChannelItem {
  id: string;
  snippet: {title: string};
  contentDetails: {relatedPlaylists: {uploads?: string}};
}
interface VideoItem {
  id: string;
  snippet: {title: string; liveBroadcastContent?: string};
  contentDetails: {duration: string; contentRating?: {ytRating?: string}};
  status: {embeddable: boolean; privacyStatus: string};
}
interface Page<T> {items: T[]; nextPageToken?: string}

function durationMs(value: string) {
  const match = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:([\d.]+)S)?)?$/.exec(value);
  if (!match) return 0;
  const [days, hours, minutes, seconds] = match.slice(1).map(n => Number(n ?? 0));
  return Math.round((((days * 24 + hours) * 60 + minutes) * 60 + seconds) * 1000);
}

export async function fetchYouTubeGroup(input: string, key: string | undefined, signal: AbortSignal): Promise<YouTubeGroup> {
  const source = parseYouTubeSource(input);
  if (!key) throw new Error("YouTube imports need an API key. Set VITE_YOUTUBE_API_KEY for this installation.");
  async function list<T>(resource: string, params: Record<string, string>): Promise<Page<T>> {
    const url = new URL("https://www.googleapis.com/youtube/v3/" + resource);
    url.search = new URLSearchParams(params).toString();
    let response: Response;
    try { response = await fetch(url, {signal, credentials: "omit", headers}); }
    catch { signal.throwIfAborted(); throw new Error("Could not reach YouTube. Check your connection and try again."); }
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      const reason = body.error?.errors?.[0]?.reason;
      if (response.status === 429 || ["quotaExceeded", "dailyLimitExceeded", "rateLimitExceeded"].includes(reason)) {
        throw new Error("YouTube’s request limit was reached. Try again later.");
      }
      if (response.status === 404 || reason === "playlistItemsNotAccessible") {
        throw new YouTubeLineupUnavailable("This channel or playlist is private or unavailable.");
      }
      if (response.status === 400 || response.status === 403) {
        throw new Error("YouTube denied the lookup. Check the link and the site’s YouTube Data API key and restrictions.");
      }
      throw new Error("YouTube could not load the lineup. Try again later.");
    }
    return response.json();
  }

  const headers = {"X-Goog-Api-Key": key};
  let playlistId: string;
  let name: string;
  let canonicalUrl: string;
  if (source.kind === "playlist") {
    playlistId = source.value;
    const playlists = await list<{snippet: {title: string}}>("playlists", {
      part: "snippet", id: playlistId, fields: "items(snippet/title)"
    });
    if (!playlists.items.length) throw new YouTubeLineupUnavailable("This playlist is private or unavailable.");
    name = playlists.items[0].snippet.title;
    canonicalUrl = "https://www.youtube.com/playlist?list=" + playlistId;
  } else {
    const filter = {channel: "id", handle: "forHandle", username: "forUsername"}[source.kind];
    const channels = await list<ChannelItem>("channels", {
      part: "snippet,contentDetails", [filter]: source.value,
      fields: "items(id,snippet/title,contentDetails/relatedPlaylists/uploads)"
    });
    const channel = channels.items[0];
    if (!channel) throw new YouTubeLineupUnavailable("YouTube could not find this channel. Check its link or @handle.");
    const uploads = channel.contentDetails.relatedPlaylists.uploads;
    if (!uploads) throw new YouTubeLineupUnavailable("This channel has no uploads to play.");
    playlistId = uploads;
    name = channel.snippet.title;
    canonicalUrl = "https://www.youtube.com/channel/" + channel.id;
  }

  const programs: Media[] = [];
  let pageToken = "";
  do {
    const page = await list<{contentDetails: {videoId: string}}>("playlistItems", {
      part: "contentDetails", playlistId, maxResults: "50", fields: "nextPageToken,items(contentDetails/videoId)",
      ...(pageToken && {pageToken})
    });
    const ids = page.items.map(item => item.contentDetails.videoId);
    if (ids.length) {
      const videos = await list<VideoItem>("videos", {
        part: "snippet,contentDetails,status", id: [...new Set(ids)].join(","),
        fields: "items(id,snippet(title,liveBroadcastContent),contentDetails(duration,contentRating/ytRating),status(embeddable,privacyStatus))"
      });
      const byId = new Map(videos.items.map(video => [video.id, video]));
      for (const youtubeId of ids) {
        const video = byId.get(youtubeId);
        if (!video?.status.embeddable || video.status.privacyStatus === "private" ||
          ["live", "upcoming"].includes(video.snippet.liveBroadcastContent ?? "") ||
          video.contentDetails.contentRating?.ytRating === "ytAgeRestricted") continue;
        const duration = durationMs(video.contentDetails.duration);
        if (duration > 0) programs.push({id: "yt/" + youtubeId, youtubeId, title: video.snippet.title, durationMs: duration});
      }
    }
    pageToken = page.nextPageToken ?? "";
  } while (pageToken);
  if (!programs.length) throw new YouTubeLineupUnavailable("There are no recorded videos available to embed in this lineup.");
  return {id: "youtube/" + playlistId, name, programs, youtube: {url: canonicalUrl, refreshedAt: Date.now()}};
}
