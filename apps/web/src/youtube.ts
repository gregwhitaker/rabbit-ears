import type {Catalog, Media, StationGroup} from "./catalog";
import {pagesUploadLimit} from "./pagesYouTubeStations";
import {readEmbeddedPlaylist, type ImportProgress} from "./youtubePlaylist";

type Source = {kind: "playlist" | "channel" | "handle" | "username" | "custom"; value: string};
export type YouTubeGroup = StationGroup & {youtube: NonNullable<StationGroup["youtube"]>};
export type YouTubePictureSize = "fill" | "fit" | "zoom";
export class YouTubeLineupUnavailable extends Error {}
const badLink = "Paste a YouTube channel link, @handle, or playlist link.";
const idPattern = /^[\w-]+$/;

export function parseYouTubePictureSize(value: string | null): YouTubePictureSize {
  return value === "fit" || value === "zoom" ? value : "fill";
}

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
    if (path[1] && /^[^\s/?#]+$/u.test(path[1])) {
      if (path[0] === "user") return {kind: "username", value: path[1]};
      if (path[0] === "c") return {kind: "custom", value: path[1]};
    }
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

async function readPublicJson(url: URL, signal: AbortSignal) {
  let response: Response;
  const lookup = url.hostname === "api.rss2json.com";
  const message = lookup ? "Could not look up the channel’s public feed. Try again or paste its /channel/ link."
    : "Could not reach YouTube. Check your connection and try again.";
  try { response = await fetch(url, {signal, credentials: "omit", referrerPolicy: "no-referrer"}); }
  catch { signal.throwIfAborted(); throw new Error(message); }
  if (!response.ok) {
    if (!lookup && [400, 401, 403, 404].includes(response.status)) throw new YouTubeLineupUnavailable("This channel or playlist is private or unavailable.");
    throw new Error(message);
  }
  return response.json();
}

function readEmbed(watchOrPlaylistUrl: string, signal: AbortSignal) {
  const url = new URL("https://www.youtube.com/oembed");
  url.search = new URLSearchParams({url: watchOrPlaylistUrl, format: "json", maxwidth: "1920", maxheight: "1080"}).toString();
  return readPublicJson(url, signal);
}

export async function readYouTubeAspectRatio(videoId: string, signal: AbortSignal) {
  const {width, height} = await readEmbed("https://www.youtube.com/watch?v=" + encodeURIComponent(videoId), signal);
  if (Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0) return width / height;
}

async function publicPlaylist(source: Source, signal: AbortSignal) {
  if (source.kind === "playlist") return {id: source.value, url: "https://www.youtube.com/playlist?list=" + source.value};
  let channelId = source.value;
  if (source.kind !== "channel") {
    // Feed discovery accepts public channel pages. Send only the normalized
    // channel path, never a user's original query string or a playlist URL.
    const name = encodeURIComponent(source.value);
    const path = source.kind === "handle" ? "@" + encodeURIComponent(source.value.slice(1))
      : (source.kind === "username" ? "user/" : "c/") + name;
    const url = new URL("https://api.rss2json.com/v1/api.json");
    url.searchParams.set("rss_url", "https://www.youtube.com/" + path);
    const data = await readPublicJson(url, signal);
    const canonical = typeof data?.feed?.link === "string" && /^https?:\/\/(?:www\.)?youtube\.com\/channel\/(UC[\w-]{22})\/?$/.exec(data.feed.link);
    if (data?.status !== "ok" || !canonical) throw new Error("Could not find this channel’s public feed. Check its link or @handle.");
    channelId = canonical[1];
  }
  return {id: "UU" + channelId.slice(2), url: "https://www.youtube.com/channel/" + channelId};
}

export async function fetchYouTubeGroup(input: string, key: string | undefined, signal: AbortSignal,
  cached?: Catalog["media"], progress?: ImportProgress): Promise<YouTubeGroup> {
  const source = parseYouTubeSource(input);
  if (key && source.kind !== "custom") {
    try { return await fetchDataApiGroup(source, key, signal); }
    catch (error) {
      signal.throwIfAborted();
      if (error instanceof YouTubeLineupUnavailable) throw error;
      // The public player is also available if a configured key expires or its quota runs out.
    }
  }
  const playlist = await publicPlaylist(source, signal);
  const meta = await readEmbed("https://www.youtube.com/playlist?list=" + playlist.id, signal);
  const name = source.kind === "playlist" ? meta.title : meta.author_name || meta.title;
  if (typeof name !== "string" || !name.trim()) throw new Error("YouTube could not identify this lineup.");
  const programs = await readEmbeddedPlaylist(playlist.id, signal, cached, progress, pagesUploadLimit(playlist.id));
  if (!programs.length) throw new YouTubeLineupUnavailable("There are no recorded videos available to embed in this lineup.");
  return {id: "youtube/" + playlist.id, name, programs, youtube: {url: playlist.url, refreshedAt: Date.now()}};
}

async function fetchDataApiGroup(source: Source, key: string, signal: AbortSignal): Promise<YouTubeGroup> {
  const headers = {"X-Goog-Api-Key": key};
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
    const filter = source.kind === "channel" ? "id" : source.kind === "handle" ? "forHandle" : "forUsername";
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
  const limit = pagesUploadLimit(playlistId);
  let pageToken = "";
  do {
    const page = await list<{contentDetails: {videoId: string}}>("playlistItems", {
      part: "contentDetails", playlistId, maxResults: String(limit ?? 50), fields: "nextPageToken,items(contentDetails/videoId)",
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
        if (programs.length === limit) break;
      }
    }
    pageToken = page.nextPageToken ?? "";
  } while (pageToken && programs.length !== limit);
  if (!programs.length) throw new YouTubeLineupUnavailable("There are no recorded videos available to embed in this lineup.");
  return {id: "youtube/" + playlistId, name, programs, youtube: {url: canonicalUrl, refreshedAt: Date.now()}};
}
